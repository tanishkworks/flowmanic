import Image from 'next/image';
import { isCareersMode } from '@/config/siteMode';
import LogoArt from './LogoArt';

interface BrandMarkProps {
  className?: string;
  style?: React.CSSProperties;
}

export default function BrandMark({ className = '', style }: BrandMarkProps) {
  if (isCareersMode()) return <LogoArt height={28} className={`wordmark ${className}`} style={style} />;
  return (
    <Image
      src="/flowmanic-logo.png"
      alt="Flowmanic"
      width={296}
      height={95}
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
