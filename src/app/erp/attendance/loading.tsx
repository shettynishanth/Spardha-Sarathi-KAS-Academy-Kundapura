export default function AttendanceLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-10 w-72 rounded bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="h-24 rounded-md border border-slate-200 bg-white" />
        <div className="h-24 rounded-md border border-slate-200 bg-white" />
        <div className="h-24 rounded-md border border-slate-200 bg-white" />
        <div className="h-24 rounded-md border border-slate-200 bg-white" />
        <div className="h-24 rounded-md border border-slate-200 bg-white" />
      </div>
      <div className="h-72 rounded-md border border-slate-200 bg-white" />
    </div>
  );
}
