// The two closing sections of the family intake: what Matt needs to prepare a family's plan
// (boundaries and leverage worksheet, treatment options, communication scripts, next steps).
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

export const FAMILY_PROVIDES_OPTIONS = [
  "A place to live or rent",
  "Money or an allowance",
  "Phone or phone plan",
  "Car, gas, or car insurance",
  "Health insurance",
  "Paying debts, fines, legal fees, or bail",
  "A job in the family business",
  "Childcare or help with their children",
  "Food and groceries",
  "Covering for them with work, school, or family",
];

export const REACTION_OPTIONS = [
  "Anger or yelling",
  "Denies or minimizes it",
  "Promises to change",
  "Blames other people",
  "Shuts down or leaves",
  "Tears or guilt",
  "Threatens to cut off contact",
  "Threatens to hurt themselves",
  "Agrees, then nothing changes",
];

export const LEVEL_OF_CARE_OPTIONS = [
  "Medical detox",
  "Residential (inpatient) treatment",
  "Day program (PHP)",
  "Intensive outpatient (IOP)",
  "Outpatient counseling",
  "Sober living",
  "Not sure - we need guidance",
];

export const FOLLOW_UP_CONTACT_OPTIONS = ["Phone call", "Text", "Email", "Zoom"];

export const TREATMENT_LOCATION_LABELS: Record<string, string> = {
  local: "Close to home only",
  "in-state": "Anywhere in our state",
  anywhere: "Anywhere in the country",
  unsure: "Not sure yet",
};

export const LOVED_ONE_AWARE_LABELS: Record<string, string> = {
  yes: "Yes, they know",
  suspects: "They may suspect",
  no: "No, they do not know",
};

/** The answers these sections collect. Kept flat so the page's autosave restores them. */
export type FamilyPlanAnswers = {
  familyProvides: string[];
  familyProvidesDetails: string;
  boundariesTried: string;
  willingToChange: string;
  notWillingToDo: string;
  boundaryFears: string;
  reactionsWhenConfronted: string[];
  trustedVoices: string;
  peopleToExclude: string;
  howFamilyCommunicates: string;
  familyConflicts: string;
  familyConflictsDetails: string;
  estrangedFamilyMembers: string;
  estrangedDetails: string;
  familySecrets: string;
  helpAlreadyTried: string;
  interventionBarriers: string;
  sessionGoals: string;
  topQuestions: string;
  lovedOneAware: string;
  upcomingDeadlines: string;
  treatmentLocation: string;
  geographicPreferences: string;
  levelsOfCareOpen: string[];
  treatmentObstacles: string;
  financialDetails: string;
  sessionAttendees: string;
  followUpContact: string[];
};

export const EMPTY_FAMILY_PLAN_ANSWERS: FamilyPlanAnswers = {
  familyProvides: [],
  familyProvidesDetails: "",
  boundariesTried: "",
  willingToChange: "",
  notWillingToDo: "",
  boundaryFears: "",
  reactionsWhenConfronted: [],
  trustedVoices: "",
  peopleToExclude: "",
  howFamilyCommunicates: "",
  familyConflicts: "",
  familyConflictsDetails: "",
  estrangedFamilyMembers: "",
  estrangedDetails: "",
  familySecrets: "",
  helpAlreadyTried: "",
  interventionBarriers: "",
  sessionGoals: "",
  topQuestions: "",
  lovedOneAware: "",
  upcomingDeadlines: "",
  treatmentLocation: "",
  geographicPreferences: "",
  levelsOfCareOpen: [],
  treatmentObstacles: "",
  financialDetails: "",
  sessionAttendees: "",
  followUpContact: [],
};

type ListField = "familyProvides" | "reactionsWhenConfronted" | "levelsOfCareOpen" | "followUpContact";

type SectionProps = {
  number: number;
  answers: FamilyPlanAnswers;
  onChange: (field: string, value: string) => void;
  onToggle: (field: ListField, option: string, checked: boolean) => void;
};

const MAX_ANSWER = 1500;

const TextQuestion = ({ id, label, hint, placeholder, value, onChange }: {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  value: string;
  onChange: (field: string, value: string) => void;
}) => (
  <div>
    <Label htmlFor={id}>{label}</Label>
    {hint && <p className="text-sm text-muted-foreground mt-1">{hint}</p>}
    <Textarea id={id} className="mt-2" placeholder={placeholder} maxLength={MAX_ANSWER} value={value} onChange={(e) => onChange(id, e.target.value)} />
  </div>
);

const CheckQuestion = ({ field, label, options, selected, onToggle, columns = 2 }: {
  field: ListField;
  label: string;
  options: string[];
  selected: string[];
  onToggle: SectionProps["onToggle"];
  columns?: 2 | 3;
}) => (
  <div>
    <Label className="mb-3 block">{label}</Label>
    <div className={`grid grid-cols-1 gap-2 ${columns === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
      {options.map((option) => {
        const id = `${field}-${option.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
        return (
          <div key={option} className="flex items-center space-x-2">
            <Checkbox id={id} checked={selected.includes(option)} onCheckedChange={(checked) => onToggle(field, option, checked === true)} />
            <Label htmlFor={id} className="font-normal text-sm">{option}</Label>
          </div>
        );
      })}
    </div>
  </div>
);

const YesNo = ({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (field: string, value: string) => void }) => (
  <div>
    <Label>{label}</Label>
    <RadioGroup value={value} onValueChange={(v) => onChange(id, v)} className="flex gap-4 mt-2">
      <div className="flex items-center space-x-2"><RadioGroupItem value="yes" id={`${id}-yes`} /><Label htmlFor={`${id}-yes`} className="font-normal">Yes</Label></div>
      <div className="flex items-center space-x-2"><RadioGroupItem value="no" id={`${id}-no`} /><Label htmlFor={`${id}-no`} className="font-normal">No</Label></div>
    </RadioGroup>
  </div>
);

export const BoundariesLeverageSection = ({ number, answers, onChange, onToggle }: SectionProps) => (
  <Card>
    <CardHeader>
      <CardTitle as="h2">Section {number}: Boundaries, Support & Communication</CardTitle>
      <p className="text-sm text-muted-foreground">
        This is what Matt uses to build your family's bottom lines, boundaries, and leverage worksheet and the words each person will use. There are no wrong answers.
      </p>
    </CardHeader>
    <CardContent className="space-y-5">
      <CheckQuestion field="familyProvides" label="What does the family currently provide for your loved one? (check all that apply)" options={FAMILY_PROVIDES_OPTIONS} selected={answers.familyProvides} onToggle={onToggle} />
      <TextQuestion id="familyProvidesDetails" label="Who provides each of these, and roughly how much?" placeholder="e.g., Mom pays rent ($1,400/month) and the phone; Dad covers car insurance; his sister watches the kids..." value={answers.familyProvidesDetails} onChange={onChange} />
      <TextQuestion id="boundariesTried" label="What boundaries or consequences has the family tried, and what happened?" placeholder="e.g., Told her she had to move out by March, then let her stay; stopped giving cash for two weeks..." value={answers.boundariesTried} onChange={onChange} />
      <TextQuestion id="willingToChange" label="If your loved one refuses help, what are you willing to change or stop?" placeholder="Be honest about what you could actually follow through on." value={answers.willingToChange} onChange={onChange} />
      <TextQuestion id="notWillingToDo" label="What are you not willing to do?" placeholder="e.g., We will not put him out on the street; I won't stop seeing my grandchildren..." value={answers.notWillingToDo} onChange={onChange} />
      <TextQuestion id="boundaryFears" label="What worries you most about holding a boundary?" placeholder="e.g., That she'll overdose, that he'll cut us off, that the family will blame me..." value={answers.boundaryFears} onChange={onChange} />

      <Separator />

      <CheckQuestion field="reactionsWhenConfronted" label="How does your loved one usually react when someone brings up their use? (check all that apply)" options={REACTION_OPTIONS} selected={answers.reactionsWhenConfronted} onToggle={onToggle} columns={3} />
      <TextQuestion id="trustedVoices" label="Who does your loved one listen to or respect most?" placeholder="Family, friends, a boss, a pastor, a coach, a doctor..." value={answers.trustedVoices} onChange={onChange} />
      <TextQuestion id="peopleToExclude" label="Is there anyone, or any topic, that reliably makes things worse?" placeholder="People who should not be part of the conversation, subjects that end it..." value={answers.peopleToExclude} onChange={onChange} />
      <TextQuestion id="howFamilyCommunicates" label="How, and how often, are you in contact with your loved one right now?" placeholder="e.g., We live together; mostly by text a few times a week; he only calls when he needs money..." value={answers.howFamilyCommunicates} onChange={onChange} />

      <Separator />

      <YesNo id="familyConflicts" label="Does the family disagree about what to do?" value={answers.familyConflicts} onChange={onChange} />
      {answers.familyConflicts === "yes" && (
        <TextQuestion id="familyConflictsDetails" label="Who disagrees, and about what?" value={answers.familyConflictsDetails} onChange={onChange} />
      )}
      <YesNo id="estrangedFamilyMembers" label="Is anyone in the family estranged or not speaking to your loved one?" value={answers.estrangedFamilyMembers} onChange={onChange} />
      {answers.estrangedFamilyMembers === "yes" && (
        <TextQuestion id="estrangedDetails" label="Who, and why?" value={answers.estrangedDetails} onChange={onChange} />
      )}
      <TextQuestion id="familySecrets" label="Is there anything some family members do not know, or that should not be raised in front of others?" hint="Only Matt sees this. It helps him avoid surprises in the session." value={answers.familySecrets} onChange={onChange} />
    </CardContent>
  </Card>
);

export const NextStepsSection = ({ number, answers, onChange, onToggle, children }: SectionProps & { children?: React.ReactNode }) => (
  <Card>
    <CardHeader>
      <CardTitle as="h2">Section {number}: Treatment Options & Your Next Steps</CardTitle>
      <p className="text-sm text-muted-foreground">
        These answers let Matt arrive with treatment options that fit your situation and a plan built around what your family needs most.
      </p>
    </CardHeader>
    <CardContent className="space-y-5">
      <TextQuestion id="helpAlreadyTried" label="What has the family already tried to get your loved one help, and how did they respond?" placeholder="Conversations, ultimatums, a past intervention, appointments they skipped..." value={answers.helpAlreadyTried} onChange={onChange} />
      <TextQuestion id="interventionBarriers" label="What has kept the family from taking action so far?" placeholder="Fear of their reaction, disagreement in the family, cost, not knowing where to start..." value={answers.interventionBarriers} onChange={onChange} />
      <TextQuestion id="sessionGoals" label="What do you most want to walk away with after talking with Matt?" value={answers.sessionGoals} onChange={onChange} />
      <TextQuestion id="topQuestions" label="What are the top questions you want answered?" placeholder="List up to three." value={answers.topQuestions} onChange={onChange} />

      <Separator />

      <div>
        <Label>Does your loved one know the family is seeking help?</Label>
        <RadioGroup value={answers.lovedOneAware} onValueChange={(v) => onChange("lovedOneAware", v)} className="flex flex-wrap gap-4 mt-2">
          {Object.entries(LOVED_ONE_AWARE_LABELS).map(([value, label]) => (
            <div key={value} className="flex items-center space-x-2"><RadioGroupItem value={value} id={`lovedOneAware-${value}`} /><Label htmlFor={`lovedOneAware-${value}`} className="font-normal">{label}</Label></div>
          ))}
        </RadioGroup>
      </div>
      <TextQuestion id="upcomingDeadlines" label="Are there dates or deadlines coming up that affect timing?" placeholder="Court dates, a job review, a lease ending, a holiday or family event, a medical procedure..." value={answers.upcomingDeadlines} onChange={onChange} />

      <Separator />

      <div>
        <Label>Where could treatment happen?</Label>
        <Select value={answers.treatmentLocation} onValueChange={(v) => onChange("treatmentLocation", v)}>
          <SelectTrigger aria-label="Where could treatment happen?" className="mt-2"><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>
            {Object.entries(TREATMENT_LOCATION_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <TextQuestion id="geographicPreferences" label="Any places you would prefer, or want to avoid?" placeholder="e.g., Near his sister in Arizona; not in our town, where everyone knows him..." value={answers.geographicPreferences} onChange={onChange} />
      <CheckQuestion field="levelsOfCareOpen" label="Which kinds of treatment is the family open to? (check all that apply)" options={LEVEL_OF_CARE_OPTIONS} selected={answers.levelsOfCareOpen} onToggle={onToggle} />
      <TextQuestion id="treatmentObstacles" label="What would make it hard for your loved one to leave for treatment?" placeholder="Work or a professional license, children, pets, school, a court order, caring for a parent..." value={answers.treatmentObstacles} onChange={onChange} />
      <TextQuestion id="financialDetails" label="Who would pay for treatment, and how?" hint="Insurance, savings, help from family. This lets Matt match options to your budget." value={answers.financialDetails} onChange={onChange} />

      <Separator />

      <TextQuestion id="sessionAttendees" label="Who will join the session with Matt?" placeholder="Names and how each is related to your loved one." value={answers.sessionAttendees} onChange={onChange} />
      <CheckQuestion field="followUpContact" label="How do you prefer to be reached for follow-up? (check all that apply)" options={FOLLOW_UP_CONTACT_OPTIONS} selected={answers.followUpContact} onToggle={onToggle} columns={3} />

      {children}
    </CardContent>
  </Card>
);

/** "Label: value" lines for the answers that were given, or null when none were. */
export const labeledAnswers = (pairs: Array<[string, string | string[] | null | undefined]>): string | null => {
  const lines = pairs
    .map(([label, value]) => [label, Array.isArray(value) ? value.join(", ") : (value ?? "").trim()] as const)
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`);
  return lines.length > 0 ? lines.join("\n") : null;
};
