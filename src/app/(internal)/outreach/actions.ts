"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/platform/auth/actor";
import { toActionError } from "@/platform/action-errors";
import * as outreach from "@/domains/outreach/service";

function refresh() {
  revalidatePath("/outreach");
  revalidatePath("/growth");
}

async function run<T>(work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    const message = toActionError(error);
    if (message === "Something went wrong. Please try again.") console.error("outreach action failed");
    return { ok: false, message };
  }
}

export async function searchLeadsAction(q: string): Promise<{ id: string; businessName: string }[]> {
  const actor = await requireOwner();
  const result = await run(() => outreach.searchOutreachLeads(actor, { q }));
  return result.ok ? result.value : [];
}

export async function logTouchAction(input: unknown): Promise<{ ok: true; id: string; message: string } | { ok: false; message: string }> {
  const actor = await requireOwner();
  const result = await run(() => outreach.createOutreachActivity(actor, input));
  if (!result.ok) return result;
  refresh();
  return { ok: true, id: result.value.id, message: "Logged." };
}

export async function logTallyAction(input: unknown): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const actor = await requireOwner();
  const result = await run(() => outreach.addOutreachTally(actor, input));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Tally added." };
}

export async function voidTouchAction(id: string): Promise<{ ok: boolean; message: string }> {
  const actor = await requireOwner();
  const result = await run(() => outreach.voidOutreachActivity(actor, { id }));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Undone." };
}

export async function createQuickLeadAction(input: unknown): Promise<{ ok: true; id: string; businessName: string } | { ok: false; message: string }> {
  const actor = await requireOwner();
  const result = await run(() => outreach.createOutreachLead(actor, input));
  if (!result.ok) return result;
  refresh();
  const name = typeof input === "object" && input && "businessName" in input && typeof input.businessName === "string" ? input.businessName : "New lead";
  return { ok: true, id: result.value.id, businessName: name };
}

export async function setDoNotContactAction(input: unknown): Promise<{ ok: boolean; message: string }> {
  const actor = await requireOwner();
  const result = await run(() => outreach.setDoNotContact(actor, input));
  if (!result.ok) return result;
  refresh();
  return { ok: true, message: "Saved." };
}
