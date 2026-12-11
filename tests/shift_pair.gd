extends SceneTree

const Shift = preload("res://scripts/shift.gd")
var failures := 0

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func _initialize() -> void:
	var service:=Shift.new()
	if not service.has_method("is_paired"):
		printerr("No contiguous boarding party available")
		quit(1)
		return
	service.configure(4)
	expect(service.move(5,9) and service.depart(),"First pair challenge opens the correct door")
	expect(service.board(7) and service.board(4,1) and service.move(6,5) and service.board(6),"Reach fully occupied stage")
	expect(service.cells.count(-1)==0 and service.depart() and service.depart(),"Get to the paired group from a full train")
	var fork:=service.snapshot()
	expect(service.stop==3 and service.waiting==[5,5] and service.is_paired(0) and service.is_paired(1),"The Muelle's two linked tickets share a destination")
	expect(service.pair_partner(0,8)==-1 and not service.board(8) and service.snapshot()==fork,"An isolated space cannot board half of the party")
	expect(service.pair_partner(1,5)==4 and service.pair_partner(0,3)==4,"Either queue member selects the same atomic party; anchors differ")
	expect(service.forecast_board(0,5)==Vector2i(0,0) and service.forecast_board(0,3)==Vector2i(0,1) and service.snapshot()==fork,"Preflight warns that one anchor traps a rider at Ribera")
	expect(service.board(3) and service.waiting.is_empty() and service.cells[3]==5 and service.cells[4]==5,"One valid input boards both neighbors simultaneously")
	var tampered:=service.snapshot()
	tampered["cells"][3]=-1
	tampered["waiting"]=[5]
	expect(not service.restore(tampered),"A half-boarded pair cannot be restored")
	var json_half: Dictionary=JSON.parse_string(JSON.stringify(tampered))
	expect(not service.restore(json_half),"Numeric normalization cannot admit a serialized half-pair")
	var json_fork: Dictionary=JSON.parse_string(JSON.stringify(fork))
	expect(service.restore(json_fork) and service.snapshot()==fork,"JSON serializes the two waiting rider numbers losslessly")
	expect(service.board(3),"Re-board the weaker anchor after serialization check")

	expect(service.depart() and service.blocked()==1 and not service.depart(),"Choosing the weak anchor causes the forecasted jam")
	expect(service.move(0,2) and service.depart() and service.board(0) and service.depart() and service.depart(),"A recovery ticket makes the weaker strategy viable")
	expect(service.moves==3 and service.outlook()["badge"]==1,"Recoverable anchor earns completion")
	expect(service.restore(fork) and service.snapshot()==fork,"Rewind across stations restores both linked tickets")
	expect(service.board(5,1) and service.depart() and service.depart() and service.board(0) and service.depart() and service.depart(),"Alternative anchor clears the route without the reserve")
	expect(service.moves==2 and service.outlook()["badge"]==2,"Strong anchor attains mastery")
	service.configure(3)
	expect(not service.is_paired(0),"Unrelated services never reinterpret old single queues as linked")
	if failures==0:
		print("Paired service: atomic boarding and preview; two distinct viable anchors; one move difference; cross-stop rewind PASS")
	quit(1 if failures>0 else 0)
