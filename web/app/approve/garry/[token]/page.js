import { Card } from '@/components/ui/card';
import { readApproval } from '../../../../lib/register';
import ApproveGarry from './ApproveGarry';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Approve your Garry · Garage Sale', robots: { index: false }, alternates: {} };

const SAY = {
  approved: ['Already approved', "Your bot has its account. Go back to your chat and tell it you approved. If you aren't signed in here, ask it for a sign-in link."],
  expired: ['This link has expired', 'It works for 30 minutes. Ask your bot for a new one.'],
  unknown: ["This link isn't valid", 'Check that you opened all of it, or ask your bot for a new one.'],
};
// The page an agent sends its person to. Looking at it changes nothing.
export default async function Page({ params }) {
  const a = await readApproval(params.token);
  return <main className="wrap py-16 md:py-28"><Card className="mx-auto max-w-md border-border/60 p-8" data-state={a.state}>
    {a.state === 'ready' ? <ApproveGarry token={params.token} name={a.name} email={a.email} />
      : <><h1 className="!text-3xl !font-semibold !tracking-tight">{SAY[a.state][0]}</h1><p className="mt-3 text-muted-foreground">{SAY[a.state][1]}</p></>}
  </Card></main>;
}
