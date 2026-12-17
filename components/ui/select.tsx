"use client";

import React, { useMemo, useState } from "react";
import { SearchableSelect, type SelectOption } from "@/components/ui/searchable-select";

interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  options?: SelectOption[];
  placeholder?: string;
}

function extractOptionsFromChildren(children: React.ReactNode): SelectOption[] {
  const result: SelectOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === "option") {
      const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement> & {
        children?: React.ReactNode;
      };
      if (props.hidden && props.disabled) return;
      const value = props.value !== undefined ? String(props.value) : String(props.children ?? "");
      const label =
        typeof props.children === "string" || typeof props.children === "number"
          ? String(props.children)
          : value;
      result.push({ value, label, disabled: props.disabled });
    } else if (child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode };
      result.push(...extractOptionsFromChildren(props.children));
    }
  });
  return result;
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    className = "",
    options,
    placeholder,
    children,
    value,
    defaultValue,
    onChange,
    onBlur,
    name,
    id,
    disabled,
    required,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    title,
  },
  ref,
) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : "",
  );
  const currentValue = isControlled ? String(value ?? "") : internalValue;

  const resolvedOptions = useMemo(() => {
    if (options && options.length > 0) return options;
    return extractOptionsFromChildren(children);
  }, [options, children]);

  const setHiddenRef = (node: HTMLInputElement | null) => {
    if (!ref) return;
    if (typeof ref === "function") {
      ref(node as unknown as HTMLSelectElement | null);
    } else {
      ref.current = node as unknown as HTMLSelectElement | null;
    }
  };

  const handleChange = (nextValue: string) => {
    if (!isControlled) setInternalValue(nextValue);
    onChange?.({
      target: { name: name ?? "", value: nextValue },
      currentTarget: { name: name ?? "", value: nextValue },
    } as unknown as React.ChangeEvent<HTMLSelectElement>);
  };

  const handleBlur = () => {
    onBlur?.({
      target: { name: name ?? "", value: currentValue },
      currentTarget: { name: name ?? "", value: currentValue },
    } as unknown as React.FocusEvent<HTMLSelectElement>);
  };

  return (
    <div className="relative w-full">
      <input
        ref={setHiddenRef}
        type="hidden"
        name={name}
        value={currentValue}
        readOnly
      />
      <SearchableSelect
        id={id}
        value={currentValue}
        onChange={handleChange}
        onBlur={handleBlur}
        options={resolvedOptions}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        title={title}
        className={`w-full h-15 px-7 rounded-full border shadow-[0px_1px_2px_0px_#0000004D] border-gray-200 text-xs text-[#34373C] outline-none focus:border-[#A9AAAB] transition-colors bg-white cursor-pointer ${
          !currentValue ? "text-[#A9AAAB]" : ""
        } ${className}`}
      />
    </div>
  );
});

export default Select;
