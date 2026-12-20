interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className="brand-lockup">
      <span className="brand-symbol" aria-hidden="true"><span>V</span></span>
      {!compact && (
        <span className="brand-wordmark">
          <strong>VertexLearn</strong>{' '}<span>AI</span>
        </span>
      )}
    </span>
  );
}
