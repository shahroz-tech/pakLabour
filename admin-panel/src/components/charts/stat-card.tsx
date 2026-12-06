import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

interface StatCardProps {
  title: string;
  value: string | number | null;
  unavailable?: boolean;
  href?: string;
  icon: LucideIcon;
  hint?: string;
}

export function StatCard({ title, value, unavailable = false, href, icon: Icon, hint }: StatCardProps) {
  const inner = (
    <Card className="transition-colors hover:border-primary/40">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{title}</span>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="mt-2 text-2xl font-bold tracking-tight">
          {unavailable ? <span className="text-sm font-medium text-destructive">Unavailable</span> : value}
        </div>
        {hint ? <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );

  return href ? <Link href={href}>{inner}</Link> : inner;
}
