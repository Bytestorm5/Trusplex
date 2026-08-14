/** Single-line text input with optional label, hint and error. */
export interface InputProps {
  /** Uppercase mono micro-label rendered above the field. */
  label?: string;
  hint?: string;
  /** Error message; replaces hint and colors the border. */
  error?: string;
  /** Render the value in Fragment Mono — use for record values, tokens, hostnames. */
  mono?: boolean;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
}
export declare function Input(props: InputProps): JSX.Element;
