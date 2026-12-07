import { useI18n } from '@/components/language-provider';
import { LegalDocumentScreen } from '@/components/legal-document-screen';
import { getLegalDocument } from '@/lib/legal';

export default function TermsScreen() {
  const { language } = useI18n();
  return <LegalDocumentScreen document={getLegalDocument('terms', language)} />;
}
