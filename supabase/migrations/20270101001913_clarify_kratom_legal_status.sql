-- Qualify the legal status in one published kratom family guide.
-- Both the interactive article and generated blog fallback read blog_posts.content.
-- Source: DEA temporary order, effective December 9, 2026:
-- https://www.federalregister.gov/documents/full_text/html/2026/12/09/2026-24914.html
do $migration$
declare
  target_slug constant text := 'kratom-addiction-warning-signs-families';
  change record;
  original_content text;
  revised_content text;
  old_count integer;
  new_count integer;
begin
  select content into original_content
    from public.blog_posts
    where slug = target_slug
    for update;

  if not found then
    -- Some environments do not contain this production CMS article.
    return;
  end if;

  revised_content := original_content;
  for change in
    select * from (values
      ($old$Kratom is a plant-based substance sold legally in most states as a powder, capsule, or tea.$old$,
       $new$Kratom is a plant-based substance commonly sold as a powder, capsule, or tea. Traditional kratom leaf is different from products containing concentrated 7-hydroxymitragynine (7-OH). A [temporary U.S. federal order](https://www.federalregister.gov/documents/full_text/html/2026/12/09/2026-24914.html) effective December 9, 2026, places 7-OH and mitragynine pseudoindoxyl in Schedule I when the order's specified concentration or ratio criteria are met, whether either is present alone or both are present together. This is not a blanket federal scheduling of botanical kratom or mitragynine itself. State restrictions may also apply.$new$),
      ($old$Just because it's legal doesn't mean it's safe.$old$,
       $new$Availability in stores or online doesn't mean a product is safe or lawful.$new$),
      ($old$Because kratom is legal and framed as "natural,"$old$,
       $new$Because kratom products are sold in stores or online and framed as "natural,"$new$),
      ($old$because the substance is legal, because they still function day-to-day,$old$,
       $new$because they assume products sold openly must be safe, because they still function day-to-day,$new$),
      ($old$partly because of the "but it's legal" factor,$old$,
       $new$partly because of the assumption that products sold openly must be safe,$new$)
    ) as replacements(old_text, new_text)
  loop
    old_count := (length(revised_content) - length(replace(revised_content, change.old_text, ''))) / length(change.old_text);
    new_count := (length(revised_content) - length(replace(revised_content, change.new_text, ''))) / length(change.new_text);

    if old_count = 0 and new_count = 1 then
      continue; -- Already corrected.
    end if;
    if old_count is distinct from 1 or new_count is distinct from 0 then
      raise exception 'Expected one original or one corrected passage in %; review the article before applying.', target_slug;
    end if;

    revised_content := replace(revised_content, change.old_text, change.new_text);
  end loop;

  -- One write only, after all five passages have passed the safeguards.
  if revised_content is distinct from original_content then
    update public.blog_posts set content = revised_content where slug = target_slug;
  end if;
end;
$migration$;
