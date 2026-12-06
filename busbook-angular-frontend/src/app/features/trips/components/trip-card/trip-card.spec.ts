import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TripCard } from './trip-card';

describe('TripCard', () => {
  let component: TripCard;
  let fixture: ComponentFixture<TripCard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TripCard],
    }).compileComponents();

    fixture = TestBed.createComponent(TripCard);
    component = fixture.componentInstance;
    component.trip = {
      id: 1,
      villeDepart: 'Agadir',
      villeArrivee: 'Casablanca',
      dateDepart: '2026-11-20T08:00:00',
      dateArrivee: '2026-11-20T14:00:00',
      prix: 120,
      bus: { id: 1, immatriculation: '12345-A-6', capacite: 40, type: 'Confort' },
    };
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('disables the card and blocks selection when departure date is in the past', () => {
    const emit = vi.spyOn(component.tripSelected, 'emit');
    component.trip = {
      ...component.trip,
      dateDepart: '2020-01-01T08:00:00',
      dateArrivee: '2020-01-01T14:00:00',
    };
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('article.trip-card') as HTMLElement;
    const button = fixture.nativeElement.querySelector('button.btn-select-trip') as HTMLButtonElement;
    expect(card.classList.contains('trip-disabled')).toBe(true);
    expect(button.disabled).toBe(true);

    component.selectTrip();
    expect(emit).not.toHaveBeenCalled();
  });
});
