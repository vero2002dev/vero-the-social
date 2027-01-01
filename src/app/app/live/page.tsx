import LiveQueue from '@/components/LiveQueue';
import { VeroPageHeader } from '@/components/VeroSurface';
import ContextFilters from '../filters/ContextFilters';

export default async function LivePage() {
  return <main className="vero-panel vero-live-page">
    <VeroPageHeader title="Live" action={<ContextFilters/>}/>
    <LiveQueue/>
  </main>;
}
