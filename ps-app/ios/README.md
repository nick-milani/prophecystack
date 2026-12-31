# PS App (iOS)

ProphecyStack mobile app - iOS native implementation using SwiftUI.

## Requirements

- Xcode 15+
- iOS 17+
- Swift 5.9+

## Project Structure

```
PSApp/
├── Sources/
│   ├── App/
│   │   ├── PSAppApp.swift          # App entry point
│   │   └── ContentView.swift       # Root view with tab navigation
│   │
│   ├── Core/
│   │   ├── Theme/
│   │   │   ├── PSColors.swift      # Color palette (Matrix Green)
│   │   │   └── PSTypography.swift  # Typography styles
│   │   │
│   │   ├── Models/
│   │   │   ├── Models.swift        # Data models
│   │   │   └── MockData.swift      # Mock data for development
│   │   │
│   │   └── Navigation/
│   │       └── (future navigation helpers)
│   │
│   ├── Features/
│   │   ├── Home/
│   │   │   └── HomeView.swift      # Results feed, templates
│   │   │
│   │   ├── Create/
│   │   │   ├── CreateProphecyView.swift    # Template browser
│   │   │   └── SmartPromptFlowView.swift   # Prompt cards + success
│   │   │
│   │   ├── ProphecyDetail/
│   │   │   └── ProphecyDetailView.swift    # Detail, runs, actions
│   │   │
│   │   └── Settings/
│   │       └── SettingsView.swift          # Account, subscription, services
│   │
│   └── Resources/
│       └── (assets, launch screen)
│
└── Package.swift
```

## Getting Started

### Option 1: Open in Xcode (Recommended)

1. Open Xcode
2. File > New > Project
3. Choose "App" template
4. Name: PSApp, Interface: SwiftUI, Language: Swift
5. Copy the `Sources/` folder content into your new project
6. Build and run

### Option 2: Swift Package (for development)

```bash
cd ps-app/ios/PSApp
swift build
```

## Features Implemented (Phase 0 + 1)

### Phase 0: Foundation ✅
- [x] SwiftUI app structure
- [x] Tab navigation (Home, Create, Settings)
- [x] Matrix Green color theme
- [x] Typography system

### Phase 1: Static UI ✅
- [x] Home screen with results feed
- [x] Template quick-start carousel
- [x] Prophecy result cards
- [x] Status badges (Active/Paused/Error)
- [x] Desktop badge for desktop-created prophecies
- [x] Template browser with categories
- [x] Category filter pills
- [x] Natural language input
- [x] Smart prompt card flow
- [x] Success state with confetti animation
- [x] Prophecy detail view
- [x] Run history
- [x] Edit on Desktop prompt
- [x] Settings with account info
- [x] Subscription display (Free/Pro/Team)
- [x] Connected services list
- [x] Notification toggles
- [x] Upgrade flow

## Color Palette

| Color | Hex | Usage |
|-------|-----|-------|
| Matrix Green | #00f7a0 | Primary, success, active |
| Purple | #cc00ff | Accent |
| Cyan | #00bfff | Info, validated |
| Red | #ff4444 | Error |
| Background | #0A0A0A | Main background |
| Card | #1A1A1A | Card backgrounds |
| Border | #2A2A2A | Card borders |

## Next Steps (Phase 2+)

- [ ] Authentication (Sign in with Apple)
- [ ] API integration
- [ ] Real data from backend
- [ ] Push notifications
- [ ] Sharing flow
- [ ] In-app purchases

## Mock Data

The app currently uses mock data defined in `MockData.swift`:
- 2 sample prophecies (What to Wear, Spending Roast)
- 17 template categories with viral hooks
- Mock user on Free tier
- Mock connected services

---

*Part of the ProphecyStack project*

