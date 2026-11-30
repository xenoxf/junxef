import { Children, isValidElement, type ReactNode } from "react";
import katex from "katex";
import DOMPurify from "dompurify";

const MAX_MATH_INPUT = 10_000;

function renderMath(math: string): string | null {
  if (math.length === 0 || math.length > MAX_MATH_INPUT) return null;
  try {
    const rendered = katex.renderToString(math, {
      throwOnError: false,
      strict: true,
      trust: false,
      output: "htmlAndMathml",
      maxExpand: 1000,
      maxSize: 100,
      displayMode: math.startsWith("$$") || math.startsWith("\\["),
    });
    const clean = DOMPurify.sanitize(rendered, {
      USE_PROFILES: { html: true, svg: true, mathMl: true },
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[#/])/i,
    });
    return clean.length > 0 ? clean : null;
  } catch {
    return null;
  }
}

function childText(child: ReactNode): string | null {
  if (!isValidElement(child)) return null;
  const props = child.props as { children?: unknown };
  return typeof props.children === "string" ? props.children : null;
}

function renderMathNode(math: string, key?: number): ReactNode {
  const html = renderMath(math);
  if (!html) return <span key={key}>{math}</span>;
  return <div key={key} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MathRenderer({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (typeof children === "string") {
    return <div className={className} style={style}>{renderMathNode(children)}</div>;
  }

  return (
    <div className={className} style={style}>
      {Children.toArray(children).map((child, index) => {
        const text = childText(child);
        if (text) return renderMathNode(text, index);
        return child;
      })}
    </div>
  );
}

export default MathRenderer;