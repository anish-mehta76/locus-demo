"""How Overture's categories map to ours, shared by build.py and metro.py."""
import re
K = {}  # taxonomy -> (category, kind)
def k(cat, **kinds):
    for kind, names in kinds.items():
        for n in names.split(): K[n] = (cat, kind.replace('_', ' '))
R = lambda s: ' '.join(x + '_restaurant' for x in s.split())
k('food', pizza='pizza_restaurant', tacos=R('mexican taco salvadoran'), noodles=R('chinese ramen vietnamese thai asian pan_asian korean'), sushi=R('sushi japanese poke'), curry=R('indian halal pakistani nepalese'), dumplings='dim_sum_restaurant',
  dinner=R('american italian french spanish greek mediterranean middle_eastern lebanese latin_american peruvian brazilian colombian venezuelan cuban african ethiopian filipino persian turkish german polish') + ' restaurant bistro tapas_bar gastropub', seafood='seafood_restaurant', steak='steakhouse barbecue_restaurant', burger='burger_restaurant hot_dog_restaurant', sandwich='sandwich_shop delicatessen bagel_shop',
  brunch='diner breakfast_and_brunch_restaurant pancake_house', soul_food='soul_food southern_american_restaurant cajun_and_creole_restaurant caribbean_restaurant jamaican_restaurant comfort_food_restaurant', veggie='vegan_restaurant vegetarian_restaurant', coffee='coffee_shop cafe coffee_roastery tea_room', bakery='bakery donut_shop', dessert='ice_cream_shop dessert_shop chocolatier cupcake_shop')
k('drinks', bar='bar cocktail_bar dive_bar lounge pub speakeasy hotel_bar gay_bar irish_pub nightlife_venue', wine_bar='wine_bar winery', brewery='brewery beer_bar beer_garden distillery', club='dance_club')
k('museums', museum='museum history_museum art_museum science_museum childrens_museum modern_art_museum', gallery='art_gallery', cultural_center='cultural_center', zoo='zoo aquarium')
k('landmarks', landmark='monument sculpture_statue public_plaza lighthouse observatory castle', market_hall='food_court')
k('parks', park='park state_park national_park', garden='botanical_garden', trail='hiking_trail nature_reserve', beach='beach')
k('movies', cinema='movie_theater drive_in_theater')
k('stage', music='music_venue jazz_and_blues_venue', theater='theatre_venue performing_arts_venue', comedy='comedy_club', opera_house='opera_house')
k('shopping', books='bookstore comic_books_store', records='vinyl_record_store music_and_dvd_store', vintage='second_hand_clothing_store antique_store', market='farmers_market flea_market market', boutique='fashion_boutique', gifts='gift_shop')
k('_station', station='train_station')
JUNK = r"(?i)\b(LLC|Inc|Corp|Catering|Closed|Franchise|Parking|Playground|Restroom|Entrance|Field|Office|Dept|Department|Wholesale|Smoke|Vape|Hookah|Strip|Gentlemen|Adult|Escort|Cannabis|Liquor|Memorial Day|Pool|Dog Park|Truck|Rental|Wedding|Studio Apartments|Starbucks|Dunkin|McDonald|Subway|Walmart|Costco|Target|7-Eleven|Church|School|PTA|Salon|Tours|Advisors?|Realty|Dental|Management|Capital|Partners|Consulting|Solutions|Condos?|Residences|Townhomes|Suites|Properties|Insurance|Chiropractic|Marketing|Association|Foundation)\b"
PARK = r"(?i)\b(Park|Gardens?|Common|Green|Greenway|Square|Trail|Trailhead|Path|Beach|Preserve|Reserve|Reservation|Refuge|Sanctuary|Woods|Forest|Lake|Pond|Island|Nature|Wildlife|Arboretum|Canyon|Hills?|Point|Cove|Bay|Falls|Creek|River|Riverwalk|Riverfront|Waterfront|Esplanade|Promenade|Meadows?|Grove|Overlook|Conservatory|Conservation|High Line|Walk|Loop)\b"
def tidy(s):
    s = re.sub(r'\s+', ' ', s).strip()
    if s.isupper() and len(s) > 4 or s.islower(): s = ' '.join(w if len(w) < 3 and not w.islower() else w.capitalize() for w in s.split())
    return s
