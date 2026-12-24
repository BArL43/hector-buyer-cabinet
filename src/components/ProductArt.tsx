import { MessageCircle, PackageSearch } from 'lucide-react'
import type { Item } from '../domain/schema'
import s from './ProductArt.module.css'

const files: Record<number, string> = {
  1: 'pipe3',
  2: 'pipe2',
  3: 'bend45',
  4: 'bend87',
  5: 'tee',
  6: 'coupler',
  7: 'cap',
  8: 'pipe160',
  9: 'valve',
  10: 'tee',
}

export function ProductArt({ item, question = false }: { item: Item; question?: boolean }) {
  const file = item.status === 'matched' ? files[item.id] : undefined
  return (
    <span className={s.picture} data-empty={!file} aria-hidden="true">
      {file ? (
        <img
          loading={item.id < 4 ? 'eager' : 'lazy'}
          decoding="async"
          width="180"
          height="180"
          alt=""
          src={`/products/${file}.webp`}
        />
      ) : question ? (
        <MessageCircle size={26} />
      ) : (
        <PackageSearch size={26} />
      )}
    </span>
  )
}
