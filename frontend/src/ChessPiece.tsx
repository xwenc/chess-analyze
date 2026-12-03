import { useId } from 'react';

// Local vector pieces keep the same silhouette on every platform and screen size.
const silhouettes: Record<string, string> = {
  p: 'M26 88 C26 76 30 72 39 66 C45 62 46 55 46 51 L37 51 L36 45 L43 40 C34 30 37 17 48 15 C61 12 68 28 57 40 L64 45 L63 51 L54 51 C54 59 58 64 64 68 C73 74 75 79 75 88 Z',
  r: 'M21 88 L21 78 Q23 73 30 72 L34 40 Q28 37 27 31 L25 15 L36 13 L38 24 L46 24 L46 12 L57 12 L57 24 L65 24 L67 14 L78 16 L76 32 Q75 37 68 40 L72 72 Q79 74 79 79 L79 88 Z M34 40 L68 40 M30 72 Q50 68 72 72 M22 78 Q50 74 78 78',
  b: 'M21 88 L21 79 Q22 74 34 72 Q22 62 28 45 Q33 30 46 19 Q40 12 46 8 Q53 4 57 10 Q60 15 53 21 L47 49 L55 49 L57 27 Q78 48 73 61 Q72 67 65 72 Q79 74 79 79 L79 88 Z M34 72 Q50 68 65 72 M22 78 Q50 74 78 78',
  n: 'M21 88 L21 78 Q22 73 29 72 Q30 61 39 54 Q46 47 48 40 L39 46 L30 55 Q25 58 20 53 L13 48 Q10 45 14 39 L28 18 L31 8 Q33 4 38 11 L43 16 Q66 17 73 37 Q80 57 67 72 Q78 74 78 79 L78 88 Z M29 72 Q50 68 67 72 M22 78 Q49 74 77 78',
  q: 'M20 88 L20 79 Q22 74 30 72 L20 42 Q9 42 10 33 Q12 24 20 27 Q26 29 23 37 L36 48 L38 26 Q28 22 32 14 Q37 5 45 11 Q51 16 44 24 L50 44 L57 24 Q50 18 55 11 Q62 4 68 12 Q74 20 64 26 L64 48 L77 37 Q72 30 79 26 Q88 22 91 31 Q94 41 82 43 L71 72 Q80 74 80 79 L80 88 Z M30 72 Q50 68 71 72 M21 79 Q50 74 79 79',
  k: 'M21 88 L21 79 Q22 74 31 72 Q13 62 12 47 Q10 29 28 29 Q39 29 45 37 L45 28 L39 28 L39 20 L45 20 L45 10 L55 10 L55 20 L62 20 L62 28 L55 28 L55 37 Q64 27 76 30 Q91 32 88 49 Q86 64 68 72 Q79 74 79 79 L79 88 Z M39 49 Q29 39 27 46 Q25 52 43 62 L43 54 Z M59 49 Q70 39 73 46 Q75 52 57 62 L57 54 Z M31 72 Q50 68 68 72 M22 79 Q50 74 78 79',
};

export default function ChessPiece({ type, color }: { type: string; color: string }) {
  const id = 'piece-' + useId().replace(/:/g, '');
  const path = silhouettes[type];
  const white = color === 'w';
  return <svg className="chess-piece" viewBox="0 0 100 100" aria-hidden="true">
    <defs><clipPath id={id}><path d={path} fillRule="evenodd"/></clipPath></defs>
    <path d={path} fill={white ? '#fafafa' : '#5c5b59'} fillRule="evenodd"/>
    <g clipPath={`url(#${id})`}>
      <path d="M52 0 C22 29 77 39 58 64 Q47 77 91 94 L105 105 L105 0Z" fill={white ? '#bcbcb9' : '#262624'} opacity={white ? '.42' : '.32'}/>
      <path d="M16 82 Q47 73 84 81" fill="none" stroke={white ? '#fff' : '#aaa9a4'} strokeWidth="3" opacity=".55"/>
      <path d="M15 56 Q14 28 39 18" fill="none" stroke={white ? '#fff' : '#bbb9b0'} strokeWidth="2" opacity=".5"/>
    </g>
    <path d={path} fill="none" stroke="#343431" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" fillRule="evenodd"/>
    {type === 'n' && <path d="M30 28 Q37 21 38 28 Q35 32 30 31Z" fill="#343431"/>}
  </svg>;
}
