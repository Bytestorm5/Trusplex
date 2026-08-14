/** Transient notification card; stack bottom-right. */
export interface ToastProps {
  tone?: "ok" | "warn" | "danger" | "info";
  title: string;
  description?: string;
  onDismiss?: () => void;
}
export declare function Toast(props: ToastProps): JSX.Element;
