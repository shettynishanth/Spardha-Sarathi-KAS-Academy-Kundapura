"use client";

import { useActionState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import {
  createAcademicYearAction,
  createBranchAction,
  provisionUserRoleAction,
  type ErpActionState,
} from "@/app/erp/actions";
import { ROLE_CODES } from "@/lib/auth/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: ErpActionState = { ok: false };

function FormStatus({ state }: { state: ErpActionState }) {
  if (!state.message) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
        state.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-900"
      }`}
    >
      {state.ok ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
      )}
      <span>{state.message}</span>
    </div>
  );
}

export function CreateBranchForm() {
  const [state, action, pending] = useActionState(createBranchAction, INITIAL_STATE);

  return (
    <form action={action} className="space-y-4">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="branch-code">Branch Code *</Label>
          <Input id="branch-code" name="code" placeholder="PUN-FC" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="branch-name">Branch Name *</Label>
          <Input id="branch-name" name="name" placeholder="Pune Study Centre" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="branch-city">City *</Label>
          <Input id="branch-city" name="city" placeholder="Pune" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="branch-state">State *</Label>
          <Input id="branch-state" name="state" placeholder="Maharashtra" required />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input id="branch-hq" name="isHeadquarters" type="checkbox" className="h-4 w-4" />
        <label htmlFor="branch-hq" className="text-xs text-slate-600">
          Mark as Headquarters
        </label>
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Add Branch
      </Button>
    </form>
  );
}

export function CreateAcademicYearForm() {
  const [state, action, pending] = useActionState(
    createAcademicYearAction,
    INITIAL_STATE
  );

  return (
    <form action={action} className="space-y-4">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="ay-code">Session Code *</Label>
          <Input id="ay-code" name="code" placeholder="2027-28" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ay-name">Display Name *</Label>
          <Input
            id="ay-name"
            name="name"
            placeholder="Academic Session 2027–28"
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ay-start">Start Date *</Label>
          <Input id="ay-start" name="startDate" type="date" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ay-end">End Date *</Label>
          <Input id="ay-end" name="endDate" type="date" required />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input id="ay-current" name="isCurrent" type="checkbox" className="h-4 w-4" />
        <label htmlFor="ay-current" className="text-xs text-slate-600">
          Set as Current Active Academic Year
        </label>
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Save Academic Year
      </Button>
    </form>
  );
}

export function ProvisionUserRoleForm({
  branches,
}: {
  branches: { id: string; code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(
    provisionUserRoleAction,
    INITIAL_STATE
  );

  return (
    <form action={action} className="space-y-4">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="user-email">User Email *</Label>
          <Input
            id="user-email"
            name="email"
            type="email"
            placeholder="manager@takshashila-academy.example"
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="user-name">Full Name *</Label>
          <Input
            id="user-name"
            name="fullName"
            placeholder="Vikram Joshi"
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="user-role">Role *</Label>
          <select
            id="user-role"
            name="roleCode"
            defaultValue="BRANCH_MANAGER"
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            {ROLE_CODES.map((role) => (
              <option key={role} value={role}>
                {role.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="user-branch">Branch Scope</Label>
          <select
            id="user-branch"
            name="branchId"
            defaultValue="GLOBAL"
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="GLOBAL">Institute-Wide (Global Roles Only)</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="user-password">
          Initial Password (required only if creating a new Auth user, min 10 chars)
        </Label>
        <Input
          id="user-password"
          name="temporaryPassword"
          type="password"
          placeholder="Optional for existing users"
        />
      </div>

      <Button type="submit" size="sm" variant="accent" disabled={pending}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Provision / Assign Role
      </Button>
    </form>
  );
}
