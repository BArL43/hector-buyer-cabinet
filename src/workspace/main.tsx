import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/base.css'
import { WorkspaceApp } from './WorkspaceApp'

const role = location.pathname.replace(/\/$/, '') === '/manager' ? 'manager' : 'buyer'
document.title =
  (role === 'manager' ? 'Панель менеджера' : 'Кабинет покупателя') + ' · Заявка № 853933 · Гектор'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WorkspaceApp role={role} />
  </StrictMode>,
)
