extends SceneTree

var failures := 0

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func _initialize() -> void:
	var type := preload("res://scripts/shift.gd")
	var variants: Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/shift-routes.json"))
	var service := type.new()
	expect(variants.size()==type.SERVICES.size() and variants.size()>=3,"Every published service needs an independent winning certificate")
	for id in range(variants.size()):
		if not service.configure(id):
			expect(false,"Service %d must be selectable" % id)
			continue
		var reached := {}
		var peak:=0
		var budget: int=service.job()[3]
		var continued_after := false
		for action: Array in variants[id]:
			var previous:=service.snapshot()
			reached[service.stop]=true
			var ok: bool
			match action[0]:
				"m": ok=service.move(action[1],action[2])
				"b": ok=service.board(action[2],action[1])
				"d": ok=service.depart()
			expect(ok,"Service %d rejected step %s at station %d" % [id,action,previous.stop])
			if action[0]=="m" and previous.stop>service.first():
				continued_after=true
			var current := service.snapshot()
			expect(service.restore(previous) and service.snapshot()==previous and service.restore(current) and service.snapshot()==current, "Every success can be restored across stages")
			peak=maxi(peak,12-service.cells.count(-1))
			expect(service.remaining()>=0 and service.moves<=budget, "Ticket budget respected")
		expect(service.finished and service.delivered==service.total_passengers(), "Service %d reaches all assigned travelers" % id)
		expect(service.outlook()["badge"]==2 and service.moves==service.outlook()["best_moves"], "Certificate attains the claimed mastery target")
		expect(reached.size()==service.final_stop()-service.first()+1,"Visited each of the authored platforms")
		if id==2 or id==3:
			expect(continued_after,"Full length service should force attention after the opening station")
		if id==4:
			expect(peak==12 and service.remaining()==1, "Final pressure test fills all 12 places while preserving the recovery ticket")
	if failures==0:
		print("Service ladder: %d certified routes, staged demands, bounded budgets, every snapshot restorable" % variants.size())
	quit(1 if failures>0 else 0)
