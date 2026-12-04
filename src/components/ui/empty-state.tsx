import { Search } from "lucide-react";
import type { ReactNode } from "react";

export type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
};

export function EmptyState({
  title,
  description,
  action,
  icon = <Search />,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;

  return (
    <div className={["campus-state", className].filter(Boolean).join(" ")}>
      <div className="campus-state__icon" aria-hidden="true">{icon}</div>
      <Heading className="campus-state__title">{title}</Heading>
      {description && <div className="campus-state__description">{description}</div>}
      {action && <div className="campus-state__actions">{action}</div>}
    </div>
  );
}
