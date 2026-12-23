// Full-screen card shared by the auth pages; it sets its own color tokens so it stays readable under any theme.
// Pass `nav` to show the app navbar above the card (used by /login and /register).
export function AuthLayout({ icon: Icon, title, subtitle, footer, nav, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {nav}
      <div className="flex flex-1 items-center justify-center px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary">
              <Icon className="h-7 w-7 text-primary-foreground" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
          </div>
          <div className="rounded-2xl border border-border bg-card p-8 text-card-foreground shadow-sm">{children}</div>
          {footer && <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>}
        </div>
      </div>
    </div>
  );
}
