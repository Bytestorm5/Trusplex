/** Status label: soft wash background, colored text. */
export interface BadgeProps {
  tone?: "neutral" | "ok" | "warn" | "danger" | "info" | "accent";
  children?: React.ReactNode;
}
export declare function Badge(props: BadgeProps): JSX.Element;
