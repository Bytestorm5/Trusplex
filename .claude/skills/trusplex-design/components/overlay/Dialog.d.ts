/** Modal dialog — the mandatory gate for destructive or linked writes. */
export interface DialogProps {
  open: boolean;
  title?: string;
  onClose?: () => void;
  /** Right-aligned action row, typically [secondary Cancel, primary/danger Confirm]. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
}
export declare function Dialog(props: DialogProps): JSX.Element | null;
