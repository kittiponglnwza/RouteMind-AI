import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Mail, MessageCircle, Phone } from 'lucide-react';

export function safeExternalHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (parsed.hostname.endsWith('.invalid') || parsed.hostname.endsWith('.example')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

type ContactItem =
  | { kind: 'phone'; label: string; href: string }
  | { kind: 'email'; label: string; href: string }
  | { kind: 'line_url'; label: string; href: string }
  | { kind: 'line_id'; label: string; copyValue: string }
  | { kind: 'link'; label: string; href: string };

function classifyContact(raw: string): ContactItem | null {
  const value = raw.trim();
  if (!value) return null;

  const phoneMatch = value.match(/(?:โทร\s*)?(0\d{1,2}[-\s]?\d{3}[-\s]?\d{4})/);
  if (phoneMatch) {
    const digits = phoneMatch[1].replace(/[^0-9]/g, '');
    return { kind: 'phone', label: phoneMatch[1], href: `tel:${digits}` };
  }

  if (/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)) {
    return { kind: 'email', label: value, href: `mailto:${value}` };
  }

  if (/^https?:\/\/(?:lin\.ee|line\.me\/ti\/p)\//i.test(value)) {
    const safe = safeExternalHref(value);
    if (safe) return { kind: 'line_url', label: 'LINE', href: safe };
  }

  const lineIdMatch = value.match(/^LINE:\s*(.+)$/i);
  if (lineIdMatch) {
    const id = lineIdMatch[1].trim();
    return { kind: 'line_id', label: `LINE ${id}`, copyValue: id };
  }

  const safeLink = safeExternalHref(value);
  if (safeLink) {
    const host = new URL(safeLink).hostname.replace(/^www\./, '');
    return { kind: 'link', label: host, href: safeLink };
  }

  return null;
}

export function ContactChips({
  contacts,
  compact = false,
  showEmpty = false,
}: {
  contacts: string[];
  compact?: boolean;
  showEmpty?: boolean;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const items = contacts
    .map(classifyContact)
    .filter((item): item is ContactItem => item !== null)
    .slice(0, compact ? 3 : 6);

  if (items.length === 0) {
    if (!showEmpty) return null;
    return <span className="text-xs text-fg-muted">ดูช่องทางติดต่อในโพสต์ต้นทาง</span>;
  }

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      setTimeout(() => setCopiedId((cur) => (cur === value ? null : cur)), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((item, idx) => {
        if (item.kind === 'phone') {
          return (
            <a
              key={`phone-${idx}`}
              href={item.href}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-well px-2 py-1 text-xs font-medium tabular-nums text-fg transition-colors hover:border-success/60 hover:text-success"
            >
              <Phone className="h-3 w-3 text-success" aria-hidden="true" />
              <span>{item.label}</span>
            </a>
          );
        }
        if (item.kind === 'email') {
          return (
            <a
              key={`email-${idx}`}
              href={item.href}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex max-w-[230px] items-center gap-1 truncate rounded-md border border-line bg-well px-2 py-1 text-xs font-medium text-fg transition-colors hover:border-accent/60 hover:text-accent"
              title={item.label}
            >
              <Mail className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </a>
          );
        }
        if (item.kind === 'line_url') {
          return (
            <a
              key={`line-url-${idx}`}
              href={item.href}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-md border border-success/40 bg-success/10 px-2 py-1 text-xs font-medium text-success transition-colors hover:bg-success/20"
            >
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              <span>{item.label}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          );
        }
        if (item.kind === 'line_id') {
          const isCopied = copiedId === item.copyValue;
          return (
            <button
              key={`line-id-${idx}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void copyText(item.copyValue);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-success/40 bg-success/10 px-2 py-1 text-xs font-medium text-success transition-colors hover:bg-success/20"
              title="คลิกเพื่อคัดลอก LINE ID"
            >
              <MessageCircle className="h-3 w-3" aria-hidden="true" />
              <span>{item.label}</span>
              {isCopied ? (
                <Check className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3 opacity-80" aria-hidden="true" />
              )}
            </button>
          );
        }
        return (
          <a
            key={`link-${idx}`}
            href={item.href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 rounded-md border border-line bg-well px-2 py-1 text-xs font-medium text-accent transition-colors hover:border-accent"
          >
            <span>{item.label}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}
