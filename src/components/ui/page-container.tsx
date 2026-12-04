import type { ComponentProps } from "react";

export type PageContainerProps = ComponentProps<"div"> & {
  size?: "default" | "content" | "narrow";
};

export function PageContainer({ className, size = "default", ...props }: PageContainerProps) {
  const classes = ["campus-container", `campus-container--${size}`, className];
  return <div {...props} className={classes.filter(Boolean).join(" ")} />;
}
