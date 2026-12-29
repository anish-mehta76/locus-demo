import { LEGAL } from '@/config/legal';
import { Col, Muted, Page, Section, T } from '@/ui/kit';

/** A heading and its paragraphs. */
export type Clause = [title: string, ...text: string[]];
export function LegalPage({ title, intro, clauses }: { title: string; intro: string; clauses: Clause[] }) {
  return (
    <Page back>
      <Col gap={6}><T v="title">{title}</T><Muted>Effective {LEGAL.effective}</Muted></Col>
      <T>{intro}</T>
      {clauses.map(([head, ...text]) => <Section key={head} title={head}>{text.map((x) => <T key={x}>{x}</T>)}</Section>)}
    </Page>
  );
}
