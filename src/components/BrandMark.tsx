import Image from 'next/image';
import { isCareersMode } from '@/config/siteMode';

interface BrandMarkProps {
  className?: string;
  style?: React.CSSProperties;
}

export default function BrandMark({ className = '', style }: BrandMarkProps) {
  const careers = isCareersMode();
  return (
    <Image
      src={careers ? '/flowmanic-logo-careers.png' : '/flowmanic-logo.png'}
      alt="Flowmanic"
      width={careers ? 555 : 296}
      height={careers ? 151 : 95}
      className={`brand-logo ${className}`}
      priority
      style={{
        height: '32px',
        width: 'auto',
        objectFit: 'contain',
        display: 'block',
        ...style,
      }}
    />
  );
}
