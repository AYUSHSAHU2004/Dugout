import type { ReactNode } from 'react'

/** name is only read out, because there is always a visible title above the table. */
export default function Table({ name, columns, children }: { name: string; columns: string[]; children: ReactNode }) {
  return (
    <table className="mt-2 w-full text-sm tabular-nums">
      <caption className="sr-only">{name}</caption>
      <thead>
        <tr className="border-b-2 border-line text-xs text-haze">
          {columns.map((column, i) => (
            <th key={column} scope="col" className={`py-1.5 font-normal ${i === 0 ? 'text-left' : 'pl-3 text-right'}`}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}
