// Maps tracker ids to their components. Add a tracker: write the
// component, add metadata to catalog.ts, then register it here.
import { MonthTracker, YearTracker } from './periods';
import { BingoTracker } from './bingo';
import { ArchiveTracker } from './archive';
import { GoalsTracker, TrophiesTracker } from './goals';
import { ActualTracker } from './actual';
import { FeedbackTracker } from './feedback';
import { AssistantSettingsTracker } from '../assistant/AssistSettings';
import { GuidedLibraryTracker } from './guided';
import { GardenTracker, FridgeTracker } from './garden';
import { SocialTracker } from './social';
import { WeeklyTracker } from './weekly';
import * as C from './closet';
import { BriefingTracker } from './briefing';
import { AllAreaSettingsTracker } from './areaSettings';
import { CalendarsTracker } from './calendars';
import * as B from './beauty';
import { SavingsTracker } from './savings';
import type { ComponentType } from 'react';
import * as P from './planning';
import * as PL from './places';
import * as KT from './killtime';
import * as R from './routines';
import * as W from './wallet';
import * as M from './mirror';
import * as L from './plant';
import * as Ph from './phone';
import { AccountTracker } from './account';
import { PetsTracker } from './pets';
import { ChoresTracker } from './chores';
import { PersonalizeTracker } from '../personal/Settings';

export type TrackerProps = { param?: string; openDev?: () => void };
export const COMPONENTS: Record<string, ComponentType<TrackerProps>> = {
  calendar: P.CalendarTracker, todos: P.TodosTracker, homework: P.HomeworkTracker, study: P.StudyTracker, availability: P.AvailabilityTracker, events: P.EventsTracker, places: PL.PlacesTracker, prep: PL.PrepTracker, killtime: KT.KillTimeTracker,
  morning: R.MorningTracker, night: R.NightTracker, routines: R.RoutinesTracker, habits: R.HabitsTracker, alarms: R.AlarmsTracker, journal: R.JournalTracker, colors: R.ColorsTracker, pixels: R.PixelsTracker, focus: R.FocusTracker,
  run: R.RoutineRunner,
  safe: W.SafeTracker, budget: W.BudgetTracker, transactions: W.TransactionsTracker, bills: W.BillsTracker, subscriptions: W.SubscriptionsTracker, upcoming: W.UpcomingTracker, shopping: W.ShoppingTracker, wishlist: W.WishlistTracker, overview: W.OverviewTracker,
  meds: M.MedsTracker, water: M.WaterTracker, food: M.FoodTracker, workouts: M.WorkoutsTracker, skincare: M.SkincareTracker, products: B.ProductsTracker, skinphotos: B.SkinDiaryTracker, hygiene: B.HygieneTracker, savings: SavingsTracker, calendars: CalendarsTracker, areasettings: AllAreaSettingsTracker, briefing: BriefingTracker, weekly: WeeklyTracker, social: SocialTracker, garden: GardenTracker, fridge: FridgeTracker, guided: GuidedLibraryTracker, assistant: AssistantSettingsTracker, feedback: FeedbackTracker, actual: ActualTracker, goals: GoalsTracker, trophies: TrophiesTracker, month: MonthTracker, year: YearTracker, bingo: BingoTracker, archive: ArchiveTracker, ootd: C.OotdHistoryTracker, closet: C.ClosetTracker, closetadd: C.ClosetAddTracker, dress: C.DressingRoomTracker, outfits: C.OutfitsTracker, laundry: C.LaundryTracker, storage: C.StorageTracker,
  plants: L.PlantsTracker, pets: PetsTracker, chores: ChoresTracker, books: L.BooksTracker, movies: L.MoviesTracker,
  inbox: Ph.InboxTracker, reminders: Ph.RemindersTracker, alarmsettings: Ph.AlarmSettingsTracker, appearance: Ph.AppearanceTracker, trackers: Ph.TrackersTracker, general: Ph.GeneralTracker, account: AccountTracker, personalize: PersonalizeTracker,
};
