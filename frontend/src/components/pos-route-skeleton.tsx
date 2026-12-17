"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface PosRouteSkeletonProps {
  pathname: string;
}

function SkeletonStatusBar({ maxWidth = "max-w-6xl" }: { maxWidth?: string }) {
  return (
    <div className={`mx-auto ${maxWidth} mb-4 flex items-center justify-between gap-4`}>
      <span className="text-xs font-semibold text-slate-600">
        Memeriksa lisensi POS...
      </span>
      <Skeleton className="h-8 w-32 rounded-lg" />
    </div>
  );
}

function TableSkeleton({
  rows = 5,
  cols = 5,
  withStats = false,
  maxWidth = "max-w-6xl",
}: {
  rows?: number;
  cols?: number;
  withStats?: boolean;
  maxWidth?: string;
}) {
  return (
    <div className={`mx-auto ${maxWidth} space-y-5`}>
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3 w-64 bg-slate-200/60" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>

      {withStats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx}>
              <CardContent className="p-4 space-y-2.5">
                <Skeleton className="h-3 w-24 bg-slate-200/60" />
                <Skeleton className="h-6 w-16" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-64 rounded-xl" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-lg bg-slate-200/60" />
          <Skeleton className="h-8 w-20 rounded-lg bg-slate-200/60" />
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 grid grid-cols-5 gap-4">
          {Array.from({ length: cols }).map((_, idx) => (
            <Skeleton key={idx} className="h-3" />
          ))}
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div
              key={rowIdx}
              className="px-4 py-3.5 grid grid-cols-5 gap-4 items-center"
            >
              {Array.from({ length: cols }).map((_, colIdx) => (
                <Skeleton
                  key={colIdx}
                  className={`h-3.5 ${
                    colIdx === 0 ? "w-4/5" : colIdx === cols - 1 ? "w-1/2" : "w-2/3"
                  } ${colIdx % 2 === 1 ? "bg-slate-200/60" : ""}`}
                />
              ))}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function PosRouteSkeleton({ pathname }: PosRouteSkeletonProps) {
  if (pathname.startsWith("/pos/orders")) {
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth="max-w-5xl" />
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-3 w-72 bg-slate-200/60" />
            </div>
            <Skeleton className="h-9 w-9 rounded-lg" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Skeleton className="h-5 w-16 rounded-md" />
                        <Skeleton className="h-4 w-28 bg-slate-200/60" />
                      </div>
                      <Skeleton className="h-3.5 w-40" />
                    </div>
                    <Skeleton className="h-5 w-20 rounded-full bg-slate-200/60" />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <Skeleton className="h-3.5 w-36 bg-slate-200/60" />
                      <Skeleton className="h-3.5 w-16" />
                    </div>
                    <div className="flex justify-between">
                      <Skeleton className="h-3.5 w-28 bg-slate-200/60" />
                      <Skeleton className="h-3.5 w-16" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-8 w-28 rounded-lg" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (pathname.startsWith("/pos/meja")) {
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth="max-w-6xl" />
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-3 w-64 bg-slate-200/60" />
            </div>
            <Skeleton className="h-9 w-32 rounded-xl" />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-4 space-y-2">
                  <Skeleton className="h-3 w-20 bg-slate-200/60" />
                  <Skeleton className="h-6 w-12" />
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-6 w-16 rounded-lg" />
                    <Skeleton className="h-5 w-16 rounded-full bg-slate-200/60" />
                  </div>
                  <Skeleton className="h-3.5 w-24 bg-slate-200/60" />
                  <div className="pt-2 flex gap-2">
                    <Skeleton className="h-8 flex-1 rounded-lg bg-slate-200/60" />
                    <Skeleton className="h-8 w-8 rounded-lg bg-slate-200/60" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (pathname.startsWith("/pos/inventory") || pathname.startsWith("/pos/users")) {
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth="max-w-6xl" />
        <TableSkeleton rows={5} cols={5} withStats={true} maxWidth="max-w-6xl" />
      </div>
    );
  }

  if (
    pathname.startsWith("/pos/product") ||
    pathname.startsWith("/pos/history") ||
    pathname.startsWith("/pos/vouchers") ||
    pathname.startsWith("/pos/absensi")
  ) {
    const maxWidth = pathname.startsWith("/pos/absensi") ? "max-w-5xl" : "max-w-6xl";
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth={maxWidth} />
        <TableSkeleton rows={5} cols={5} withStats={false} maxWidth={maxWidth} />
      </div>
    );
  }

  if (pathname.startsWith("/pos/tampilan")) {
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth="max-w-6xl" />
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-3 w-72 bg-slate-200/60" />
            </div>
            <Skeleton className="h-9 w-36 rounded-xl" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <Card key={idx}>
                  <CardContent className="p-5 space-y-4">
                    <Skeleton className="h-4 w-40" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Skeleton className="h-10 rounded-lg bg-slate-200/60" />
                      <Skeleton className="h-10 rounded-lg bg-slate-200/60" />
                    </div>
                    <Skeleton className="h-16 w-full rounded-lg bg-slate-200/60" />
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="lg:col-span-5">
              <Card className="mx-auto max-w-xs rounded-3xl">
                <CardContent className="p-4 space-y-4">
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <div className="grid grid-cols-2 gap-3">
                    <Skeleton className="h-28 rounded-xl bg-slate-200/60" />
                    <Skeleton className="h-28 rounded-xl bg-slate-200/60" />
                    <Skeleton className="h-28 rounded-xl bg-slate-200/60" />
                    <Skeleton className="h-28 rounded-xl bg-slate-200/60" />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (pathname.startsWith("/pos/integrasi")) {
    return (
      <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
        <SkeletonStatusBar maxWidth="max-w-5xl" />
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="space-y-2">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-3 w-72 bg-slate-200/60" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Array.from({ length: 2 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-5 space-y-4">
                  <Skeleton className="h-5 w-36" />
                  <Skeleton className="h-9 w-full rounded-lg bg-slate-200/60" />
                  <Skeleton className="h-9 w-full rounded-lg bg-slate-200/60" />
                  <Skeleton className="h-9 w-32 rounded-lg" />
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <div className="space-y-3">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3.5 w-full bg-slate-200/60" />
                <Skeleton className="h-3.5 w-3/4 bg-slate-200/60" />
                <Skeleton className="h-9 w-40 rounded-lg" />
              </div>
              <Skeleton className="h-44 w-44 mx-auto rounded-2xl bg-slate-200/60" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-busy="true" aria-label="Memeriksa lisensi POS">
      <SkeletonStatusBar maxWidth="max-w-full" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 flex-1 rounded-xl" />
            <Skeleton className="h-9 w-36 rounded-xl bg-slate-200/60" />
            <Skeleton className="h-9 w-9 rounded-xl bg-slate-200/60" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-24 rounded-lg bg-slate-200/60" />
            <Skeleton className="h-8 w-24 rounded-lg bg-slate-200/60" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-2.5 space-y-2.5">
                  <Skeleton className="h-24 w-full rounded-lg bg-slate-200/60" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-3 w-1/2 bg-slate-200/60" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4">
          <Card>
            <CardContent className="p-4 space-y-4">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-9 w-full rounded-lg bg-slate-200/60" />
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <Skeleton className="h-10 w-full rounded-lg bg-slate-200/60" />
                <Skeleton className="h-10 w-full rounded-lg bg-slate-200/60" />
                <Skeleton className="h-10 w-full rounded-lg bg-slate-200/60" />
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex justify-between">
                  <Skeleton className="h-3.5 w-20 bg-slate-200/60" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
