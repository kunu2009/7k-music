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
    md: 'w-9 h-9',
    lg: 'w-12 h-12',
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div
        className={`${sizeClasses[size]} border-2 border-blue-200/20 border-t-blue-200 rounded-full animate-spin`}
      />
      {text && <p className="text-blue-100/70 text-sm">{text}</p>}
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
    <div className="glass-surface rounded-2xl flex flex-col items-center justify-center gap-3 py-14 px-5 text-center">
      {icon && <div className="text-blue-100/40">{icon}</div>}
      <h3 className="text-white text-lg font-semibold">{title}</h3>
      {description && <p className="text-blue-100/70 text-sm max-w-md">{description}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-2 px-5 py-2.5 pill-action text-sm font-medium"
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="glass-surface rounded-2xl overflow-hidden animate-pulse">
          <div className="aspect-video bg-blue-200/10" />
          <div className="p-3.5 space-y-2.5">
            <div className="h-4 bg-blue-200/10 rounded w-5/6" />
            <div className="h-3 bg-blue-200/10 rounded w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
};
