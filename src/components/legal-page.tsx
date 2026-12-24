import Link from "next/link";

export function LegalPage({ title, sections }: { title: string; sections: [string, string][] }) {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <Link href="/" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">← NexusAI CRM</Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: 25 December 2026</p>
      {sections.map(([heading, body]) => (
        <section key={heading} className="mt-8">
          <h2 className="text-lg font-semibold">{heading}</h2>
          <p className="mt-2 leading-7 text-muted-foreground">{body}</p>
        </section>
      ))}
      <p className="mt-10 border-t pt-6 text-sm">
        {email ? <>Questions or requests: <a className="underline" href={`mailto:${email}`}>{email}</a></> : "Questions or requests: contact the operator of this site."}
      </p>
    </main>
  );
}
