// The family assessment, as a Family Readiness Intensive client meets it from the link in
// their confirmation email: the page says what it is for, the two planning sections collect
// the answers Matt builds the family's plan from, and those answers are sent on the fields
// the admin view and PDF already show. The ordinary intake stays an ordinary intake.
// Every outside request is intercepted, so nothing real is submitted or emailed.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/assessment-intensive-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const DRAFT_KEY = 'fi_assessment_draft_v1';

// Sections 1 to 11 already answered on an earlier visit and saved on this device.
const savedDraft = (currentSection) => JSON.stringify({
  savedAt: Date.now(),
  currentSection,
  formData: {
    contactName: 'Jane Doe',
    contactRelationship: 'parent',
    contactEmail: 'jane@example.com',
    contactPhone: '(555) 555-0100',
    fullName: 'Sam Doe',
    age: '27',
    primarySubstances: 'Alcohol',
  },
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const open = async (path, draftSection) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const submissions = [];
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (!url.pathname.includes('/functions/v1/')) return route.abort();
      if (url.pathname.endsWith('/submit-assessment')) submissions.push(request.postDataJSON());
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, id: 'synthetic' }) });
    });
    if (draftSection) {
      await page.goto(`${origin}/robots.txt`);
      await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DRAFT_KEY, savedDraft(draftSection)]);
    }
    await page.goto(`${origin}${path}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    return { context, page, submissions };
  };
  const next = (page) => page.getByRole('button', { name: 'Next', exact: true }).click();

  // --- 1. The ordinary intake: no intensive wording, and the same new questions. ---
  {
    const { context, page } = await open('/assessment');
    await page.getByRole('heading', { level: 1, name: 'Confidential Intervention Intake' }).waitFor();
    await page.getByText('Section 1 of 14').waitFor();
    await page.getByText('This is the detailed intake (14 sections).').waitFor();
    await page.getByRole('link', { name: 'Take the 20-question self-check first' }).waitFor();
    assert.equal(await page.getByText('Thank you for booking your Family Readiness Intensive').count(), 0);
    // Required fields still stop the family from moving on.
    await next(page);
    await page.getByText('Please complete "Your Full Name" in Section 1: Contact Information.', { exact: true }).first().waitFor();
    await page.getByText('Section 1 of 14').waitFor();
    await context.close();
    console.log('PASS assessment: the ordinary intake is unchanged apart from its two new sections');
  }

  // --- 2. From the confirmation email: explained, completed, and sent as session prep. ---
  {
    const { context, page, submissions } = await open('/assessment?for=intensive&utm_source=intensive_confirmation&utm_medium=email&utm_campaign=readiness_intensive_prep', 12);
    await page.getByRole('heading', { level: 1, name: 'Family Readiness Intensive: Pre-Session Assessment' }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Take the 20-question self-check first' }).count(), 0, 'no "book a call" detour for a paying client');

    // Section 12: a history of violence now asks what happened.
    await page.getByText('Section 12 of 14').waitFor();
    assert.equal(await page.locator('#violenceDetails').count(), 0);
    await page.locator('#vh-yes').click();
    await page.locator('#violenceDetails').fill('Punched a wall in March. No one hurt.');
    assert.equal(await page.locator('#familySignature').count(), 0, 'the signature has moved to the last section');
    await next(page);

    // Section 13: boundaries, support and communication.
    await page.getByText('Section 13 of 14').waitFor();
    await page.getByText('Section 13: Boundaries, Support & Communication').waitFor();
    await page.getByLabel('A place to live or rent').click();
    await page.getByLabel('Phone or phone plan').click();
    await page.locator('#familyProvidesDetails').fill('Mom pays rent, $1,400 a month');
    await page.locator('#boundariesTried').fill('Said he had to move out, then let him stay');
    await page.locator('#willingToChange').fill('Stop paying rent');
    await page.locator('#notWillingToDo').fill('Call the police on him');
    await page.locator('#boundaryFears').fill('That he will cut us off');
    await page.getByLabel('Denies or minimizes it').click();
    await page.getByLabel('Shuts down or leaves').click();
    await page.locator('#trustedVoices').fill('His grandfather');
    await page.locator('#howFamilyCommunicates').fill('We live together');
    assert.equal(await page.locator('#familyConflictsDetails').count(), 0);
    await page.locator('#familyConflicts-yes').click();
    await page.locator('#familyConflictsDetails').fill('Dad thinks we are overreacting');
    await page.locator('#estrangedFamilyMembers-no').click();
    await next(page);

    // Section 14: treatment options and next steps, then sign.
    await page.getByText('Section 14 of 14').waitFor();
    await page.getByText('Section 14: Treatment Options & Your Next Steps').waitFor();
    await page.locator('#helpAlreadyTried').fill('Two talks; he promised to cut back');
    await page.locator('#interventionBarriers').fill('We did not know where to start');
    await page.locator('#sessionGoals').fill('A plan the whole family follows');
    await page.locator('#topQuestions').fill('Do we need an intervention?');
    await page.locator('#lovedOneAware-suspects').click();
    await page.locator('#upcomingDeadlines').fill('Court date January 20');
    await page.getByLabel('Where could treatment happen?').click();
    await page.getByRole('option', { name: 'Anywhere in the country' }).click();
    await page.locator('#geographicPreferences').fill('Not in our town');
    await page.getByLabel('Residential (inpatient) treatment').click();
    await page.getByLabel('Not sure - we need guidance').click();
    await page.locator('#treatmentObstacles').fill('His job');
    await page.locator('#financialDetails').fill('Insurance plus savings');
    await page.locator('#sessionAttendees').fill('Jane (mother), Tom (father)');
    await page.getByLabel('Text', { exact: true }).click();
    await page.getByLabel('Zoom', { exact: true }).click();

    // Signing is still required, now on the last section.
    await page.getByRole('button', { name: 'Submit Assessment' }).click();
    assert.equal(submissions.length, 0, 'nothing is sent without the signature');
    await page.locator('#familySignature').fill('Jane Doe');
    await page.getByRole('button', { name: 'Submit Assessment' }).click();
    await page.getByRole('heading', { name: 'Thank you — your assessment was received' }).waitFor();
    await page.getByText('Matt will review your answers before your Family Readiness Intensive session').waitFor();

    assert.equal(submissions.length, 1);
    const sent = submissions[0];
    assert.equal(sent.intake_for, 'readiness-intensive');
    assert.equal(sent.contact_email, 'jane@example.com');
    assert.equal(sent.loved_one_name, 'Sam Doe');
    assert.equal(sent.family_signature, 'Jane Doe');
    assert.equal(sent.violence_history, 'yes');
    assert.equal(sent.violence_details, 'Punched a wall in March. No one hurt.');
    assert.equal(sent.boundaries_assessment, [
      'Family currently provides: A place to live or rent, Phone or phone plan',
      'Who provides what: Mom pays rent, $1,400 a month',
      'Boundaries tried and what happened: Said he had to move out, then let him stay',
      'Willing to change or stop: Stop paying rent',
      'Not willing to do: Call the police on him',
      'Worries about holding a boundary: That he will cut us off',
    ].join('\n'));
    assert.equal(sent.family_communication_patterns, [
      'Reacts to the subject with: Denies or minimizes it, Shuts down or leaves',
      'Listens to / respects: His grandfather',
      'Current contact: We live together',
    ].join('\n'));
    assert.equal(sent.family_conflicts, 'yes');
    assert.equal(sent.family_conflicts_details, 'Dad thinks we are overreacting');
    assert.equal(sent.estranged_family_members, 'no');
    assert.equal(sent.intervention_barriers, [
      'Already tried, and the response: Two talks; he promised to cut back',
      'What has kept the family from acting: We did not know where to start',
    ].join('\n'));
    assert.equal(sent.treatment_goals, [
      'Wants from the session: A plan the whole family follows',
      'Top questions: Do we need an intervention?',
    ].join('\n'));
    assert.equal(sent.geographic_preferences, [
      'Where treatment could happen: Anywhere in the country',
      'Places preferred or to avoid: Not in our town',
    ].join('\n'));
    assert.equal(sent.treatment_preferences, [
      'Open to: Residential (inpatient) treatment, Not sure - we need guidance',
      'Would make leaving for treatment hard: His job',
    ].join('\n'));
    assert.equal(sent.financial_details, 'Who would pay for treatment, and how: Insurance plus savings');
    assert.equal(sent.additional_information, [
      'Completed for: Family Readiness Intensive session',
      'Loved one knows the family is seeking help: They may suspect',
      'Dates or deadlines: Court date January 20',
      'Joining the session: Jane (mother), Tom (father)',
      'Prefers follow-up by: Text, Zoom',
    ].join('\n'));
    // The saved answers are cleared from the device once submitted.
    assert.equal(await page.evaluate((key) => window.localStorage.getItem(key), DRAFT_KEY), null);
    await context.close();
    console.log('PASS assessment: intensive client sees the pre-session version; planning answers are sent on the existing fields');
  }

  // --- 3. A client who comes back later without the emailed link is still recognized. ---
  {
    const { context, page } = await open('/assessment?for=intensive');
    // The first section explains what this is for and when to finish it.
    await page.getByText('Thank you for booking your Family Readiness Intensive').waitFor();
    await page.getByText('Please finish at least 24 hours before your session so Matt has time to review it.').waitFor();
    await page.locator('#contactName').fill('Jane Doe');
    await page.waitForFunction((key) => (window.localStorage.getItem(key) || '').includes('readiness-intensive'), DRAFT_KEY);
    await page.goto(`${origin}/assessment`);
    await page.getByRole('heading', { level: 1, name: 'Family Readiness Intensive: Pre-Session Assessment' }).waitFor();
    assert.equal(await page.locator('#contactName').inputValue(), 'Jane Doe');
    await context.close();
    console.log('PASS assessment: returning without the link keeps the saved answers and the pre-session version');
  }
} finally {
  await browser.close();
}
