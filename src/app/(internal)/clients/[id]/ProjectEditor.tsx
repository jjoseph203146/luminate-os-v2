"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ageLabel,
  dateInputValue,
  formatMoney,
  projectContractLabel,
  projectDeliveryLabel,
  projectDeliveryStatus,
  PROJECT_CONTRACT_STATUSES,
  PROJECT_DELIVERY_STATUSES,
  PROJECT_NAME_MAX,
  PROJECT_NOTE_MAX,
} from "@/domains/clients/rules";
import type { ClientProject } from "@/domains/clients/types";
import { Icon } from "@/ui/Icon";
import { Pill } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { idle } from "@/ui/action-state";
import { BTN_PRIMARY, BTN_SMALL, INPUT, TEXTAREA, Stack } from "@/ui/forms";
import { updateProjectAction } from "./actions";

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "Not recorded");

function Kv({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3.5 border-t border-line py-2 text-[14px]">
      <span className="flex-none text-dim">{label}</span>
      <span className="min-w-0 text-right [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

export function ProjectEditor({ clientId, project, nowIso }: { clientId: string; project: ClientProject; nowIso: string }) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [state, formAction, pending] = useActionState(updateProjectAction, idle);
  const wasPending = useRef(false);
  const formId = useId();
  const errorId = `${formId}-error`;
  const statusId = `${formId}-status`;
  const launched = project.launchedAt !== null;
  const delivery = projectDeliveryStatus(project.launchedAt);
  const now = new Date(nowIso);

  const close = () => {
    setOpen(false);
    queueMicrotask(() => triggerRef.current?.focus());
  };

  const openEditor = () => {
    setFormKey((n) => n + 1);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    firstFieldRef.current?.focus();
  }, [open, formKey]);

  useEffect(() => {
    if (pending) wasPending.current = true;
    if (!wasPending.current || state.status !== "ok") return;
    wasPending.current = false;
    setOpen(false);
    router.refresh();
    queueMicrotask(() => triggerRef.current?.focus());
  }, [pending, state, router]);

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-surface px-4 py-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{project.name ?? "Unnamed project"}</div>
          <div className="mt-0.5 text-[13px] text-dim">Contract · {projectContractLabel(project.contractStatus)}</div>
        </div>
        <Pill tone={launched ? "green" : project.blockerNote ? "amber" : "blue"}>{projectDeliveryLabel(delivery)}</Pill>
      </div>
      <div>
        <Kv label="Build value">{project.buildValue === null ? "Not recorded" : formatMoney(project.buildValue)}</Kv>
        <Kv label="Target date">{date(project.targetDate)}</Kv>
        <Kv label="Launched">{date(project.launchedAt)}</Kv>
        <Kv label="Last deployed">{project.lastDeployedAt ? `${date(project.lastDeployedAt)} (${ageLabel(project.lastDeployedAt, now)})` : "Not recorded"}</Kv>
      </div>
      {project.blockerNote && (
        <div className="flex gap-1.5 text-[13px] leading-[1.45] text-red">
          <Icon name="error" size={16} />
          <span>{project.blockerNote}</span>
        </div>
      )}
      <div className="flex justify-end">
        <button ref={triggerRef} type="button" className={BTN_SMALL} onClick={openEditor}>
          Edit
        </button>
      </div>

      <Sheet open={open} onClose={close} title={`Edit ${project.name ?? "project"}`}>
        <form key={formKey} action={formAction} className="flex min-h-0 flex-1 flex-col" aria-describedby={state.status === "error" ? errorId : undefined}>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <input type="hidden" name="clientId" value={clientId} />
            <input type="hidden" name="projectId" value={project.id} />
            <Stack label="Project name">
              <input
                ref={firstFieldRef}
                id={`${formId}-name`}
                name="name"
                defaultValue={project.name ?? ""}
                required
                maxLength={PROJECT_NAME_MAX}
                className={INPUT}
                autoComplete="off"
              />
            </Stack>
            <div className="grid grid-cols-2 gap-3">
              <Stack label="Status">
                <select id={statusId} name="status" defaultValue={delivery} className={INPUT}>
                  {PROJECT_DELIVERY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {projectDeliveryLabel(s)}
                    </option>
                  ))}
                </select>
              </Stack>
              <Stack label="Contract">
                <select id={`${formId}-contract`} name="contractStatus" defaultValue={project.contractStatus} className={INPUT}>
                  {PROJECT_CONTRACT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {projectContractLabel(s)}
                    </option>
                  ))}
                </select>
              </Stack>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stack label="Launched date">
                <input id={`${formId}-launched`} name="launchedAt" type="date" defaultValue={dateInputValue(project.launchedAt)} className={INPUT} />
              </Stack>
              <Stack label="Last deployed">
                <input id={`${formId}-deployed`} name="lastDeployedAt" type="date" defaultValue={dateInputValue(project.lastDeployedAt)} className={INPUT} />
              </Stack>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stack label="Target date">
                <input id={`${formId}-target`} name="targetDate" type="date" defaultValue={dateInputValue(project.targetDate)} className={INPUT} />
              </Stack>
              <Stack label="Build value">
                <input
                  id={`${formId}-value`}
                  name="buildValue"
                  inputMode="decimal"
                  defaultValue={project.buildValue === null ? "" : String(project.buildValue)}
                  placeholder="0.00"
                  className={INPUT}
                  autoComplete="off"
                />
              </Stack>
            </div>
            <Stack label="Project note">
              <textarea
                id={`${formId}-note`}
                name="blockerNote"
                defaultValue={project.blockerNote ?? ""}
                maxLength={PROJECT_NOTE_MAX}
                className={TEXTAREA}
              />
            </Stack>
            <Stack label="Add a timestamped note">
              <textarea
                id={`${formId}-activity`}
                name="activityNote"
                maxLength={5000}
                placeholder="Saved on this client with the time and who added it."
                className={TEXTAREA}
              />
            </Stack>
            <div aria-live="polite" aria-atomic="true">
              {state.status === "error" && (
                <p id={errorId} role="alert" className="rounded-[10px] border border-red bg-surface px-3 py-2.5 text-[13.5px] text-ink">
                  {state.message}
                </p>
              )}
              {state.status === "ok" && (
                <p role="status" className="rounded-[10px] border border-green bg-surface px-3 py-2.5 text-[13.5px] text-ink">
                  {state.message}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-none justify-end gap-2 border-t border-line px-4 py-3">
            <button type="button" className={BTN_SMALL} onClick={close}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={BTN_PRIMARY}>
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </Sheet>
    </div>
  );
}
