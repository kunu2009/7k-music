import React from 'react';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  text?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'md',
  text,
}) => {
  const sizeClasses = {
    sm: 'w-5 h-5',
    md: 'w-8 h-8',
    lg: 'w-11 h-11',
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div
        className={`${sizeClasses[size]} border-2 border-white/15 rounded-full animate-spin`}
        style={{ borderTopColor: 'var(--theme-primary)' }}
      />
      {text && <p className="text-white/60 text-sm">{text}</p>}
    </div>
  );
};

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => {
  return (
    <div className="glass-surface rounded-3xl flex flex-col items-center justify-center gap-3 py-14 px-5 text-center">
      {icon && <div className="text-white/35">{icon}</div>}
      <h3 className="text-white text-lg font-semibold">{title}</h3>
      {description && <p className="text-white/60 text-sm max-w-md">{description}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-2 px-5 py-2.5 min-h-[44px] rounded-xl theme-primary-btn text-sm font-semibold"
        >
          {action.label}
        </button>
      )}
    </div>
  );
};

interface VideoGridSkeletonProps {
  count?: number;
}

export const VideoGridSkeleton: React.FC<VideoGridSkeletonProps> = ({ count = 8 }) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2.5 animate-pulse">
          <div className="aspect-video rounded-2xl bg-white/[0.06]" />
          <div className="space-y-1.5 px-0.5">
            <div className="h-4 bg-white/[0.08] rounded w-5/6" />
            <div className="h-3 bg-white/[0.05] rounded w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
};
