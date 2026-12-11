extends SceneTree

var fails := 0
var game

func _initialize() -> void:
	exercise.call_deferred()

func check(ok: bool, why: String) -> void:
	if not ok:
		fails+=1
		printerr(why)

func at(index: int) -> Vector2:
	var p:Vector2=game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	return game.view.position+p

func click(where: Vector2) -> void:
	for down: bool in [true,false]:
		var e:=InputEventMouseButton.new()
		e.pressed=down
		e.position=where
		e.global_position=where
		e.button_index=MOUSE_BUTTON_LEFT
		root.push_input(e,true)

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(2)
	game._choose_line("cumbre")
	game.route.stop=2
	game.route.waiting.assign([4])
	game.selected_queue=0
	game._refresh()
	click(at(11))
	check(game.route.cells[11]==4,"Boarding at Mercado must still place the traveler immediately")
	var pawn=game.carriage.pawns.get(11)
	check(is_instance_valid(pawn) and pawn.position.x < -2.35 and absf(pawn.position.z)<1.50,"Passenger boards Cumbre from its open left platform, not the right")
	var crossed:=false
	for _i in range(13):
		await frames(1)
		crossed=crossed or (pawn.position.x < -1.50 and pawn.position.x > -2.44 and absf(pawn.position.z)<.12)
	check(crossed,"Entry crosses the actual central opening on the left")
	await frames(4)
	check(is_instance_valid(pawn) and pawn.position.is_equal_approx(game.carriage.spot(11)),"Arrival ends in the selected seat")
	# An immediate second action must keep the entry on the still-open left steps.
	game.route.waiting.assign([5])
	game.selected_queue=0
	click(at(4))
	var reroute:Node3D=game.carriage.pawns[4]
	click(at(4))
	click(at(2))
	check(game.route.cells[2]==5 and game.carriage.pawns[2]==reroute and reroute.position.x<-2.35,"Rapid movement immediately retargets the boarding passenger")
	var kept_gate:=false
	for _i in range(10):
		await frames(1)
		kept_gate=kept_gate or (reroute.position.x<-1.5 and reroute.position.x>-2.50 and absf(reroute.position.z)<.10)
	check(kept_gate and reroute.position.is_equal_approx(game.carriage.spot(2)),"Retargeting still walks through the physical gate and lands in the new seat")
	# A real two-sided puzzle state whose only legal exits are on the right.
	game._choose_line("ribera")
	game.route.stop=2
	game.route.cells.assign([2,-1,-1,4,4,-1,-1,-1,-1,-1,-1,-1])
	game.route.waiting.clear()
	game.selected_queue=-1
	game.carriage.setup(game.route.cells)
	game._refresh()
	var steps:Array=game.route.preview(2)[0]
	check(steps.size()==4 and steps.back()==5,"Fixture must require an aisle turn before the right exit")
	var passenger:Node3D=game.carriage.pawns[0]
	click(Vector2(195,791))
	check(game.route.stop==3 and game.route.delivered==1,"Departure rules score exactly once")
	check(game.title_label.text=="Mercado","Keep the platform the passenger is using until they have stepped off")
	if game.carriage.has_method("exit_points"):
		check(game.carriage.exit_points(steps)[1].is_equal_approx(game.carriage.spot(1)),"Visual route begins along the same aisle turn shown by preview")
		check(game.carriage.exit_points(steps).back().x>2.35,"Visual route ends on the right platform")
	else:
		check(false,"Exit must use the legal preview turn rather than tween straight across")
	var evidence:=OS.get_environment("DOOR_PROOF")
	if not evidence.is_empty():
		await frames(7)
		check(root.get_texture().get_image().save_png(evidence)==OK,"Save runtime platform verification frame")
	await frames(30)
	check(not is_instance_valid(passenger) and not game.busy and game.title_label.text=="Muelle","Arrival never leaves figures or locks behind")
	# Reduced motion keeps the same results without moving in from outside.
	game.reduced=true
	game.route.waiting.assign([5])
	game.selected_queue=0
	click(at(11))
	check(game.carriage.pawns[11].position.is_equal_approx(game.carriage.spot(11)),"Reduced motion boards directly into the selected spot")
	print("Playable platform checks: ","PASS" if fails==0 else "FAIL")
	quit(0 if fails==0 else 1)
