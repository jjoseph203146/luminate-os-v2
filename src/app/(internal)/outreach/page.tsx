import { requireOwner } from "@/platform/auth/actor";
import { getOutreach, outreachLeadLabel } from "@/domains/outreach/service";
import { OutreachView } from "./OutreachView";

export const metadata = { title: "Outreach" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string | string[]; range?: string | string[]; grain?: string | string[]; cohort?: string | string[]; log?: string | string[]; lead?: string | string[] }>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function OutreachPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireOwner();
  const params = await searchParams;
  const leadId = first(params.lead);
  const [model, name] = await Promise.all([
    getOutreach(actor, {
      tab: first(params.tab),
      range: first(params.range),
      grain: first(params.grain),
      cohort: first(params.cohort),
    }),
    leadId ? outreachLeadLabel(actor, leadId) : Promise.resolve(null),
  ]);
  const preset = leadId && name ? { id: leadId, businessName: name } : null;
  return <OutreachView model={model} preset={preset} logOpen={first(params.log) === "1" || preset !== null} />;
}
