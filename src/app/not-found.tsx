import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <section className="py-24 bg-slate-50">
      <div className="container max-w-xl text-center space-y-5">
        <span className="inline-block rounded-sm bg-navy-900 px-3 py-1 text-xs font-bold uppercase tracking-widest text-saffron-500">
          404 • Page Not Found
        </span>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-navy-900">
          The requested page could not be located
        </h1>
        <p className="text-sm sm:text-base text-slate-600">
          The link may have moved or been updated. Return to the homepage or browse our coaching programmes.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button asChild variant="default">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" />
              Back to Home
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/courses">Explore Courses</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
