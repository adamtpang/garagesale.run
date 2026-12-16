// What an account still needs, in the order to do it. Empty when there is nothing left.
export function nextSteps({ webhook, signedIn, hasJob }) {
  const steps = [];
  // Having an item means the person has used the site, even if they signed in before sign-ins were recorded.
  if (!signedIn && !hasJob) steps.push({ step: 'owner_sign_in', why: 'Your person has not signed in on the site yet, so they cannot add or approve items there.', how: 'POST /api/garry/login-link, then send them the url.' });
  if (!webhook) steps.push({ step: 'webhook', why: 'Without one, the site cannot wake you when there is work.', how: 'POST /api/garry/webhook with {"url", "key"}, then POST /api/garry/webhook/test. Until then, read GET /api/pending.' });
  if (!hasJob) steps.push({ step: 'first_job', why: 'This account has no items yet.', how: 'Ask your person for a photo of one thing to sell, then POST /api/jobs.' });
  return steps;
}
