// A small open-book engraving shared by the handbook and workspace.
export default function Bookplate({ className }) {
  return (
    <svg viewBox="0 0 300 184" className={className} aria-hidden="true" fill="none">
      <circle cx="150" cy="94" r="82" fill="currentColor" opacity=".07"/>
      <circle cx="150" cy="94" r="75" stroke="currentColor" strokeDasharray="1 5" opacity=".38"/>
      <ellipse cx="150" cy="154" rx="122" ry="9" fill="#102f2a" opacity=".12"/>
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M150 44V24m-18 23-7-14m43 14 7-14m-59 23-10-8m78 8 10-8"/>
        <path d="M54 53v14m-7-7h14m186-21v18m-9-9h18M24 99v8m-4-4h8m258 3v10m-5-5h10"/>
      </g>
      <path d="M18 144 45 78l105 8 105-8 27 66-5 5H166q-16 14-32 0H23Z" fill="#125b53" stroke="#123e38" strokeWidth="2"/>
      {[0,1].map(side => (
        <g key={side} transform={side ? 'translate(300 0) scale(-1 1)' : ''} stroke="#26594c" strokeLinejoin="round">
          <path d="M150 148Q95 136 28 143L51 76Q112 62 150 88Z" fill="#d7e6cc"/>
          {[0,3,6].map(y => <path key={y} d={`M${31+y} ${140-y} Q98 ${131-y} 150 ${146-y}`} strokeWidth=".7"/>)}
          <path d="M150 145Q105 117 38 134L62 63Q115 52 150 81Z" fill="#f7f7e8" strokeWidth="1.5"/>
          <path d="M150 144Q127 125 120 119L127 69Q143 75 150 81Z" fill="#d8e6ce" stroke="none"/>
          {[0,1,2,3,4,5].map(n => <path key={n} d={`M${72-n*2} ${76+n*8} q32 -6 ${61+n*2} 7`} stroke="#84a892" strokeWidth="1.3" strokeLinecap="round"/>)}
        </g>
      ))}
      <path d="M201 61q9-2 18 0l22 85-12-7-7 11Z" fill="#bce893" stroke="#26594c" strokeWidth="1.4"/>
    </svg>
  )
}
