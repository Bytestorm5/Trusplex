/** Native select styled to match Input. */
export interface SelectProps {
  label?: string;
  hint?: string;
  /** Convenience list; strings or {value,label}. Alternatively pass <option> children. */
  options?: Array<string | { value: string; label: string }>;
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children?: React.ReactNode;
}
export declare function Select(props: SelectProps): JSX.Element;
