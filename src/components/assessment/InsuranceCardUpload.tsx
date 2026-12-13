import { useState, useRef } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Upload, X, CreditCard, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface InsuranceCardUploadProps {
  frontUrl: string;
  backUrl: string;
  onUpload: (field: string, url: string) => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
// Photos larger than this are scaled down before upload. A card is readable well below
// full camera resolution, and a smaller file uploads far faster on a phone connection.
const SHRINK_ABOVE_BYTES = 3 * 1024 * 1024;
const MAX_PHOTO_EDGE = 2400;

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

// The file's real type decides the extension, so a photo saved with an unusual name
// (".jfif", no extension at all) is still accepted. The name is only a fallback for
// devices that report no type.
const uploadExtension = (file: File): string | null => {
  if (EXT_BY_MIME[file.type]) return EXT_BY_MIME[file.type];
  if (file.type) return null;
  const fromName = (file.name.split('.').pop() || '').toLowerCase();
  return ALLOWED_EXTS.includes(fromName) ? fromName : null;
};

// Returns a smaller JPEG copy of a large photo, or the original file whenever that is
// not possible (not an image, already small, or the browser cannot decode it).
const shrinkLargePhoto = async (file: File): Promise<File> => {
  if (!file.type.startsWith('image/') || file.size <= SHRINK_ABOVE_BYTES) return file;
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not read the photo'));
      img.src = objectUrl;
    });
    const longEdge = Math.max(img.naturalWidth, img.naturalHeight);
    if (!longEdge) return file;
    const scale = Math.min(1, MAX_PHOTO_EDGE / longEdge);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;
    return new File([blob], 'insurance-card.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
};

const InsuranceCardUpload = ({ frontUrl, backUrl, onUpload }: InsuranceCardUploadProps) => {
  const [uploadingFront, setUploadingFront] = useState(false);
  const [uploadingBack, setUploadingBack] = useState(false);
  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const uploadFile = async (original: File, side: 'front' | 'back') => {
    const isUploading = side === 'front' ? setUploadingFront : setUploadingBack;
    isUploading(true);

    try {
      const file = await shrinkLargePhoto(original);
      if (file.size > MAX_UPLOAD_BYTES) {
        throw new Error(
          file.type === 'application/pdf'
            ? 'That file is larger than 10MB. Please upload a smaller file, or a photo of the card instead.'
            : 'That photo is too large to upload. Please retake it at a lower resolution, or upload a screenshot of it.',
        );
      }
      const fileExt = uploadExtension(file);
      if (!fileExt) throw new Error('Please upload a JPG, PNG, WebP, or PDF file.');

      const { data: signed, error: signError } = await supabase.functions.invoke('insurance-card-upload-url', {
        body: { side, ext: fileExt },
      });
      if (signError || !signed?.path || !signed?.token) {
        // A non-2xx reply arrives as an error whose body holds the function's own message.
        let serverMessage = '';
        try {
          const context = (signError as { context?: { json?: () => Promise<{ error?: unknown }> } } | null)?.context;
          serverMessage = String((await context?.json?.())?.error || '');
        } catch {
          serverMessage = '';
        }
        if (/too many/i.test(serverMessage)) {
          throw new Error('Too many uploads in a short time. Please wait a few minutes and try again.');
        }
        throw new Error('We could not start the upload. Please try again in a moment. This step is optional, so you can also continue without it.');
      }
      const filePath: string = signed.path;

      const { error: uploadError } = await supabase.storage
        .from('insurance-cards')
        .uploadToSignedUrl(filePath, signed.token, file);

      if (uploadError) {
        console.error('Insurance card upload failed:', uploadError);
        throw new Error('The upload did not go through. Please check your connection and try again. This step is optional, so you can also continue without it.');
      }

      // Get the file path (not public URL since bucket is private)
      const fieldName = side === 'front' ? 'insuranceCardFrontUrl' : 'insuranceCardBackUrl';
      onUpload(fieldName, filePath);

      toast({
        title: "Upload successful",
        description: `Insurance card ${side} uploaded successfully.`,
      });
    } catch (error: any) {
      console.error('Upload error:', error);
      toast({
        title: "Upload failed",
        description: error.message || "Failed to upload insurance card. Please try again.",
        variant: "destructive",
      });
    } finally {
      isUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, side: 'front' | 'back') => {
    const file = e.target.files?.[0];
    // Clear the input so choosing the same file again (after removing it or a
    // failed upload) still fires onChange.
    e.target.value = '';
    if (!file) return;

    if (!uploadExtension(file)) {
      toast({
        title: "Invalid file type",
        description: "Please upload a JPG, PNG, WebP, or PDF file.",
        variant: "destructive",
      });
      return;
    }

    // Size is checked in uploadFile, after a large photo has been scaled down.
    uploadFile(file, side);
  };

  const removeFile = (side: 'front' | 'back') => {
    const fieldName = side === 'front' ? 'insuranceCardFrontUrl' : 'insuranceCardBackUrl';
    onUpload(fieldName, '');
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-foreground flex items-center gap-2">
          <CreditCard className="h-5 w-5" />
          Health Insurance Card (Optional)
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          Uploading your loved one's insurance card helps us coordinate treatment options in advance. 
          We'll verify benefits with potential treatment centers to ensure they accept the patient's 
          insurance, so you'll have vetted options ready when the time comes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Front of Card */}
        <div className="space-y-2">
          <Label>Front of Insurance Card</Label>
          <input
            ref={frontInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => handleFileChange(e, 'front')}
          />
          
          {frontUrl ? (
            <div className="border-2 border-primary/30 rounded-lg p-4 bg-primary/5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-primary">
                  <Check className="h-4 w-4" />
                  <span>Front uploaded</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeFile('front')}
                  className="text-destructive hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full h-24 border-dashed border-2 hover:border-primary/50"
              onClick={() => frontInputRef.current?.click()}
              disabled={uploadingFront}
            >
              {uploadingFront ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Uploading...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Upload front of card</span>
                </div>
              )}
            </Button>
          )}
        </div>

        {/* Back of Card */}
        <div className="space-y-2">
          <Label>Back of Insurance Card</Label>
          <input
            ref={backInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => handleFileChange(e, 'back')}
          />
          
          {backUrl ? (
            <div className="border-2 border-primary/30 rounded-lg p-4 bg-primary/5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-primary">
                  <Check className="h-4 w-4" />
                  <span>Back uploaded</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeFile('back')}
                  className="text-destructive hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="w-full h-24 border-dashed border-2 hover:border-primary/50"
              onClick={() => backInputRef.current?.click()}
              disabled={uploadingBack}
            >
              {uploadingBack ? (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Uploading...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Upload className="h-6 w-6 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Upload back of card</span>
                </div>
              )}
            </Button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Accepted formats: JPG, PNG, WebP, or PDF. Maximum file size: 10MB.
        Your insurance information is kept confidential and secure.
      </p>
    </div>
  );
};

export default InsuranceCardUpload;