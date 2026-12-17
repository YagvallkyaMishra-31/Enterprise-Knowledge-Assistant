import Bookplate from './Bookplate'

export default function WorkspaceIntro() {
  return (
    <aside className="hidden lg:flex flex-1 flex-col justify-center items-center text-center bg-[#103d3b] px-12 py-12">
      <Bookplate className="w-72 xl:w-80 text-[#c4e7ac] mb-10" />
      <h2 className="text-4xl xl:text-[44px] font-semibold text-white leading-[1.12] tracking-tight">
        Your documents,<br />one conversation away.
      </h2>
      <p className="mt-5 max-w-sm text-base leading-relaxed text-[#c4d9d1]">
        Ask a question, read the answer and follow the citation back to the passage it came from.
      </p>
    </aside>
  )
}
