import type { GuideStructuredContent } from './guide.types'

const guideDataEn: GuideStructuredContent = {
  pwaSteps: [
    {
      step: 1,
      title: 'Open Profile Menu',
      desc: 'Click your profile icon (your name) at the top-right corner of the screen.'
    },
    {
      step: 2,
      title: 'Click "Install App"',
      desc: 'The "Install App" option appears automatically when your device or browser supports PWA installation.'
    },
    {
      step: 3,
      title: 'Confirm Installation',
      desc: 'Press Install in the browser prompt, and WMS HRIS will be added to your home screen or desktop.'
    }
  ],
  hotkeyGroups: [
    {
      label: 'Global Navigation',
      items: [
        { keys: ['Alt', '1 - 5'], desc: 'Switch between primary modules (WMS, Media, Attendance, etc.).' },
        { keys: ['Alt', 'T'], desc: 'Cycle through display themes.' },
        { keys: ['Alt', 'L'], desc: 'Toggle application language (Indonesian / English).' },
        { keys: ['Alt', 'Shift', 'L'], desc: 'Sign out of the application (Logout).' },
        { keys: ['Alt', '/'], desc: 'Open the keyboard shortcut cheat sheet modal.' }
      ]
    },
    {
      label: 'Modal & Table Actions',
      items: [
        { keys: ['/'], desc: 'Focus the cursor directly into the search input.' },
        { keys: ['Alt', 'S'], desc: 'Save / Submit data (while a form modal is open).' },
        { keys: ['Alt', 'N'], desc: 'Create a new record (opens modal).' },
        { keys: ['Alt', 'R'], desc: 'Refresh the active table immediately.' },
        { keys: ['Alt', 'A'], desc: 'Select all visible table items for Bulk Actions.' },
        { keys: ['Esc'], desc: 'Close the currently active modal.' }
      ]
    }
  ],
  faqCategories: [
    {
      label: 'Account & Access',
      icon: 'fa-solid fa-circle-info',
      items: [
        {
          q: 'I forgot my password. How do I reset it?',
          a: 'Self-service password reset is disabled for security. Contact your IT Admin to reset it via Admin Panel > User Management.'
        },
        {
          q: 'Why can I not see certain menus (such as Admin Panel)?',
          a: 'Visible menus depend on your account role and permissions. Only users with matching permissions can access restricted modules. Contact an Admin if you need additional access.'
        },
        {
          q: 'Is my session safe if I close the browser without logging out?',
          a: 'Your session stays active until the authentication token expires. For better security, always log out (Alt+Shift+L) after finishing work, especially on shared devices.'
        }
      ]
    },
    {
      label: 'WMS (Concepts & Rules)',
      icon: 'fa-solid fa-warehouse',
      items: [
        {
          q: 'Can stock ever go below zero (negative)?',
          a: 'No. The system strictly blocks any operation (sales, transfers, or adjustments) that would result in negative stock. This fundamental validation rule cannot be bypassed.'
        },
        {
          q: 'What is the difference between a regular Product and a Package (Bundle)?',
          a: 'A Product is a standalone unit with a unique SKU (e.g., Soap). A Package is a virtual bundle combining multiple products under a new SKU (e.g., Bath Bundle = 3x Soap + 1x Shampoo). Package stock is derived from its smallest available component.'
        },
        {
          q: 'What is the difference between Stock Opname and Stock Adjustment?',
          a: 'Stock Opname is a bulk reconciliation using an Excel sheet to align an entire warehouse at once. Stock Adjustment is a targeted single-item correction for a specific product and location.'
        },
        {
          q: 'Why does an item not appear in search results?',
          a: 'Make sure the product is Active (not soft-deleted) and its SKU is registered. Search is case-insensitive and matches both SKU and Product Name.'
        },
        {
          q: 'Can a stock transfer be undone after submission?',
          a: 'No. Every stock movement is final and recorded in the audit log. If a mistake occurs, submit a reverse transfer to correct the balances.'
        },
        {
          q: 'Which files can be imported into the system?',
          a: 'The system supports Excel (.xlsx) imports for two workflows: Stock Adjustment (bulk stock correction) and Attendance records (employee clock logs).'
        },
        {
          q: 'How do I export data from the system?',
          a: 'Export tools are available on the Reports page (Admin Panel > Reports). Exports run asynchronously as background jobs and can be downloaded once complete.'
        },
        {
          q: 'What do GOOD and BAD condition mean on returns?',
          a: 'GOOD means returned merchandise is sellable and restored to inventory. BAD means the item is damaged or defective and will not increase sellable stock.'
        }
      ]
    },
    {
      label: 'HRIS (Attendance & Personnel)',
      icon: 'fa-solid fa-users',
      items: [
        {
          q: 'What happens if an employee forgets to clock out?',
          a: 'The system records the clock-out timestamp as empty (NULL). HR Admins must manually correct it in the Attendance module so work duration and overtime calculate accurately.'
        },
        {
          q: 'What is late tolerance (flexible minutes) on a Shift?',
          a: 'Each shift defines a grace period called "flexible_minutes". If set to 15 minutes for an 08:00 shift, employees arriving up to 08:15 are marked "Present" rather than "Late".'
        },
        {
          q: 'Are public holidays recognized automatically?',
          a: 'Yes, once the date is added to the Holidays table by an Admin. Employees absent on a registered holiday receive the "HOLIDAY" status instead of "ABSENT".'
        }
      ]
    }
  ]
}

export default guideDataEn
