"use client";

import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, AlertCircle, Loader2, Send } from "lucide-react";
import { enquirySchema, type EnquiryFormValues } from "@/lib/validations/enquiry";
import { INSTITUTE_CONFIG } from "@/config/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface EnquiryFormProps {
  defaultExam?: EnquiryFormValues["targetExam"];
  heading?: string;
}

export function EnquiryForm({
  defaultExam = "UPSC CSE",
  heading = "Admission & Counseling Enquiry",
}: EnquiryFormProps) {
  const [serverState, setServerState] = useState<{
    status: "idle" | "success" | "error";
    referenceId?: string;
    message?: string;
  }>({ status: "idle" });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EnquiryFormValues>({
    resolver: zodResolver(enquirySchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      targetExam: defaultExam,
      preferredMode: "Hybrid",
      preferredBranch: INSTITUTE_CONFIG.branches[0].name,
      message: "",
      consent: false,
      website: "",
    },
  });

  const onSubmit = async (values: EnquiryFormValues) => {
    setServerState({ status: "idle" });
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await response.json();

      if (!response.ok || !json.ok) {
        const fieldErrors = json?.error?.fieldErrors as
          | Record<string, string[] | undefined>
          | undefined;
        if (fieldErrors) {
          for (const [key, messages] of Object.entries(fieldErrors)) {
            if (messages && messages.length > 0) {
              setError(key as keyof EnquiryFormValues, {
                type: "server",
                message: messages[0],
              });
            }
          }
        }
        setServerState({
          status: "error",
          message:
            json?.error?.message ??
            "Please review your details and submit again.",
        });
        return;
      }

      setServerState({
        status: "success",
        referenceId: json.data?.referenceId,
        message: json.message,
      });
      reset();
    } catch {
      setServerState({
        status: "error",
        message: "Network error while submitting enquiry. Please check your connection.",
      });
    }
  };

  return (
    <div className="rounded-md border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <div className="mb-6">
        <h3 className="font-display text-xl font-bold text-navy-900">{heading}</h3>
        <p className="mt-1 text-sm text-slate-600">
          Request batch schedules, fee structure details, or a 1-on-1 academic counseling call.
        </p>
      </div>

      {serverState.status === "success" && (
        <div
          role="status"
          className="mb-6 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Enquiry Validated (Reference:{" "}
                <span className="tabular-nums">{serverState.referenceId}</span>)
              </p>
              <p className="text-xs text-emerald-800 leading-relaxed">
                {serverState.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {serverState.status === "error" && (
        <div
          role="alert"
          className="mb-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900 flex items-start gap-3"
        >
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <p>{serverState.message}</p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Honeypot anti-spam field */}
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
          {...register("website")}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full Name *</Label>
            <Input
              id="fullName"
              placeholder="e.g. Ananya Deshpande"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? "fullName-error" : undefined}
              {...register("fullName")}
            />
            {errors.fullName && (
              <p id="fullName-error" className="text-xs text-red-600">
                {errors.fullName.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone">Mobile Number (10 Digits) *</Label>
            <Input
              id="phone"
              type="tel"
              placeholder="98XXXXXXXX"
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? "phone-error" : undefined}
              {...register("phone")}
            />
            {errors.phone && (
              <p id="phone-error" className="text-xs text-red-600">
                {errors.phone.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email Address *</Label>
            <Input
              id="email"
              type="email"
              placeholder="aspirant@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <p id="email-error" className="text-xs text-red-600">
                {errors.email.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="targetExam">Target Examination *</Label>
            <Controller
              control={control}
              name="targetExam"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="targetExam">
                    <SelectValue placeholder="Select target exam" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UPSC CSE">UPSC CSE</SelectItem>
                    <SelectItem value="State PSC">State PSC (KAS / PCS)</SelectItem>
                    <SelectItem value="SSC & Railways">SSC &amp; Railways</SelectItem>
                    <SelectItem value="Banking & Insurance">Banking &amp; Insurance</SelectItem>
                    <SelectItem value="Defence">Defence (CDS / NDA)</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            {errors.targetExam && (
              <p className="text-xs text-red-600">{errors.targetExam.message}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="preferredMode">Preferred Study Mode *</Label>
            <Controller
              control={control}
              name="preferredMode"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="preferredMode">
                    <SelectValue placeholder="Select learning mode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Offline Classroom">Offline Classroom</SelectItem>
                    <SelectItem value="Hybrid">Hybrid (Classroom + Backup)</SelectItem>
                    <SelectItem value="Live Online">Live Online</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="preferredBranch">Preferred Study Centre *</Label>
            <Controller
              control={control}
              name="preferredBranch"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="preferredBranch">
                    <SelectValue placeholder="Select centre" />
                  </SelectTrigger>
                  <SelectContent>
                    {INSTITUTE_CONFIG.branches.map((branch) => (
                      <SelectItem key={branch.id} value={branch.name}>
                        {branch.name}
                      </SelectItem>
                    ))}
                    <SelectItem value="Online Only">Online Only</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="message">Academic Background / Questions (Optional)</Label>
          <Textarea
            id="message"
            placeholder="Share your graduation stream, target exam year (e.g., 2027), or batch timing preference."
            aria-invalid={Boolean(errors.message)}
            aria-describedby={errors.message ? "message-error" : undefined}
            {...register("message")}
          />
          {errors.message && (
            <p id="message-error" className="text-xs text-red-600">
              {errors.message.message}
            </p>
          )}
        </div>

        <div className="flex items-start gap-2.5 pt-1">
          <input
            id="consent"
            type="checkbox"
            aria-invalid={Boolean(errors.consent)}
            aria-describedby={errors.consent ? "consent-error" : undefined}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-royal-600 focus:ring-royal-600"
            {...register("consent")}
          />
          <label htmlFor="consent" className="text-xs text-slate-600 leading-relaxed">
            I authorize {INSTITUTE_CONFIG.shortName} admissions staff to contact me via phone or email regarding batch schedules and counseling.
          </label>
        </div>
        {errors.consent && (
          <p id="consent-error" className="text-xs text-red-600">
            {errors.consent.message}
          </p>
        )}

        <Button
          type="submit"
          variant="accent"
          size="lg"
          disabled={isSubmitting}
          className="w-full sm:w-auto"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Validating &amp; Submitting...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Submit Admission Enquiry
            </>
          )}
        </Button>
      </form>
    </div>
  );
}
