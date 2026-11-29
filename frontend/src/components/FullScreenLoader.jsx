import { LoaderCircle } from 'lucide-react';

export default function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f7f5]">
      <LoaderCircle className="animate-spin text-emerald-600" size={36} />
    </div>
  );
}
