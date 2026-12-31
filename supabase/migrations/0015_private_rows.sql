-- The key in the app is public, so anyone signed in can ask for table rows directly, without the app. Until now that answered with
-- everything they could see of someone, down to the exact time of each check-in, which the app never shows. From here on a person can
-- read only their own rows. What others may see of them still arrives through functions, which pick out what to give and check who is asking.
drop policy see on users;
create policy own on users for select using (id = auth.uid());
do $$ declare t text; begin -- each of these keeps its `own` rule
  foreach t in array array['taste_profiles', 'checkins', 'ratings', 'wants', 'itinerary_stops'] loop execute format('drop policy see on %I', t); end loop;
end $$;
-- Public guides too. person_page and my_people show them to people who may see their owner.
drop policy shared on itineraries;
-- Signed out, there's nothing of anyone's to read. Cities, neighborhoods and places stay open to all.
revoke all on itineraries, itinerary_stops, guides from anon;
-- Only the rules above needed the app's roles to ask this. The functions that still use it run as their owner.
revoke execute on function can_see(uuid) from public, anon, authenticated;
