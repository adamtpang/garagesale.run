import { json } from '../../../lib/store';
export const dynamic = 'force-dynamic';
// Any address under /api that isn't a route. Agents get the same JSON error shape here as everywhere else.
const none = () => json({ error: 'There is no endpoint at this address.' }, 404);
export async function GET() { return none(); }
export async function POST() { return none(); }
export async function PUT() { return none(); }
export async function PATCH() { return none(); }
export async function DELETE() { return none(); }
