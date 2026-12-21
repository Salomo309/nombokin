import Link from "next/link";

export function LegalPage({ title, sections }: { title: string; sections: Array<[string, string]> }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Link href="/" className="text-sm font-semibold text-primary hover:underline">← Beranda</Link>
      <h1 className="mt-6 font-serif text-3xl font-bold">{title}</h1>
      <div className="mt-8 space-y-6">
        {sections.map(([heading, body]) => (
          <section key={heading}>
            <h2 className="font-serif text-lg font-bold">{heading}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
