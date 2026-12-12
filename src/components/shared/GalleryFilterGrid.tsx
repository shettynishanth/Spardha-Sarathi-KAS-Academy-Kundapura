"use client";

import { useState } from "react";
import { Maximize2 } from "lucide-react";
import { GALLERY_ITEMS, type GalleryItem } from "@/data/institute";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const ALBUMS: ("All" | GalleryItem["album"])[] = [
  "All",
  "Campus & Lecture Halls",
  "Library & Reading Room",
  "Seminars & Mentorship",
  "Felicitation",
];

export function GalleryFilterGrid() {
  const [album, setAlbum] = useState<"All" | GalleryItem["album"]>("All");
  const [activeItem, setActiveItem] = useState<GalleryItem | null>(null);

  const items =
    album === "All"
      ? GALLERY_ITEMS
      : GALLERY_ITEMS.filter((item) => item.album === album);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        {ALBUMS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={album === tab}
            onClick={() => setAlbum(tab)}
            className={cn(
              "rounded-md px-4 py-2 text-xs sm:text-sm font-semibold border transition-colors",
              album === tab
                ? "bg-navy-900 text-white border-navy-900"
                : "bg-white text-navy-900 border-slate-200 hover:bg-slate-50"
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={`View ${item.title}`}
            onClick={() => setActiveItem(item)}
            className="group text-left rounded-md border border-slate-200 bg-white overflow-hidden transition-all hover:shadow-md hover:border-navy-700/40"
          >
            <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden">
              <img
                src={item.imageSrc}
                alt={item.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md bg-navy-950/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                <Maximize2 className="h-4 w-4" />
              </span>
            </div>
            <div className="p-5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-saffron-700">
                {item.album}
              </span>
              <h3 className="mt-1 font-display text-base font-bold text-navy-900">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                {item.caption}
              </p>
            </div>
          </button>
        ))}
      </div>

      <Dialog open={Boolean(activeItem)} onOpenChange={() => setActiveItem(null)}>
        <DialogContent className="max-w-3xl">
          {activeItem && (
            <>
              <DialogHeader>
                <DialogTitle>{activeItem.title}</DialogTitle>
                <DialogDescription>{activeItem.album}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                  <img
                    src={activeItem.imageSrc}
                    alt={activeItem.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <p className="text-sm text-slate-600">{activeItem.caption}</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
