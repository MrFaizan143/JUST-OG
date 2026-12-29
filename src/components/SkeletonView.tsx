import React from 'react';

export const SkeletonView: React.FC = () => {
  return (
    <div className="space-y-5" aria-label="Loading workspace">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 h-44 rounded-[20px] glass-card p-5 space-y-4">
          <div className="h-4 w-28 rounded-full skeleton-shimmer" />
          <div className="h-9 w-40 rounded-full skeleton-shimmer" />
          <div className="h-16 w-full rounded-[12px] skeleton-shimmer" />
        </div>
        <div className="lg:col-span-6 grid grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-20 rounded-[20px] glass-card p-4 flex flex-col justify-between">
              <div className="h-3 w-20 rounded-full skeleton-shimmer" />
              <div className="h-6 w-14 rounded-full skeleton-shimmer" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <div
            key={idx}
            className="h-44 rounded-[20px] glass-card p-4 flex flex-col justify-between"
          >
            <div className="flex justify-between items-center">
              <div className="h-4 w-24 rounded-full skeleton-shimmer" />
              <div className="h-5 w-16 rounded-full skeleton-shimmer" />
            </div>
            <div className="h-14 w-full rounded-[12px] skeleton-shimmer" />
            <div className="flex justify-between items-center">
              <div className="h-9 w-20 rounded-full skeleton-shimmer" />
              <div className="h-9 w-28 rounded-full skeleton-shimmer" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
