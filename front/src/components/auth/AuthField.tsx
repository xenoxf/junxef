import type { InputHTMLAttributes, Ref } from "react";
import styles from "../../styles/AuthField.module.css";

type AuthFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  inputRef?: Ref<HTMLInputElement>;
};

export function AuthField({ id, label, inputRef, ...inputProps }: AuthFieldProps) {
  return (
    <div className={styles.field}>
      {/* placeholder=" " enables the floating label via :placeholder-shown */}
      <input id={id} ref={inputRef} placeholder=" " className={styles.input} {...inputProps} />
      <label htmlFor={id} className={styles.label}>{label}</label>
    </div>
  );
}
