-- Update only the two published guides reviewed for emergency-routing/storage copy.
-- The browser and build-time crawler fallback both read blog_posts.content.
do $migration$
declare
  change record;
  original_content text;
begin
  for change in
    select *
    from (values
      (
        'addiction-and-isolation-why-loved-one-pulls-away-from-family',
        $old$Keep naloxone (Narcan) in your home and car. Call or text 988 if you fear for their life. Request a welfare check if you cannot reach them.$old$,
        $new$Keep naloxone (Narcan) where you can reach it quickly. Follow the storage instructions on the label, protect it from freezing and extreme heat, and don't leave it in a parked car. In the U.S., call 911 right away if you suspect an overdose or someone is in immediate physical danger. Give naloxone if available for a suspected opioid overdose and follow the dispatcher's instructions. For crisis support when there is no immediate physical danger, call or text 988.$new$
      ),
      (
        'addiction-and-isolation-why-loved-one-pulls-away-from-family',
        $old$If you fear for their life, call or text 988 or request a welfare check right away.$old$,
        $new$In the U.S., call 911 right away for a suspected overdose, immediate physical danger, or another medical emergency. For crisis support when there is no immediate physical danger, call or text 988.$new$
      ),
      (
        'nitazene-addiction-synthetic-opioids-stronger-than-fentanyl-family-guide',
        $old$Keep naloxone (Narcan) in your home, your car, and your bag. It is available over the counter at most pharmacies.$old$,
        $new$Keep naloxone (Narcan) where you can reach it quickly. Follow the storage instructions on the label, protect it from freezing and extreme heat, and don't leave it in a parked car. It is available over the counter at most pharmacies.$new$
      )
    ) as replacements(slug, old_text, new_text)
  loop
    begin
      select content into strict original_content
      from public.blog_posts
      where slug = change.slug
      for update;
    exception when no_data_found then
      -- Some environments have not seeded these production CMS articles.
      continue;
    end;

    if strpos(original_content, change.new_text) > 0
       and strpos(original_content, change.old_text) = 0 then
      continue;
    end if;

    if original_content is null
       or length(original_content) - length(replace(original_content, change.old_text, ''))
          <> length(change.old_text) then
      raise exception 'Expected one matching passage in %; review the current article before applying.', change.slug;
    end if;

    update public.blog_posts
    set content = replace(original_content, change.old_text, change.new_text)
    where slug = change.slug;
  end loop;
end;
$migration$;
