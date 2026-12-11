extends SceneTree
# Real projected GUI replay: choose a plausible but bad move, cross the stage boundary,
# walk the tug of decisions back, and finish correctly without restarting.

var game
var failures := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func click(where: Vector2) -> void:
	for down: bool in [true,false]:
		var e:=InputEventMouseButton.new()
		e.pressed=down
		e.position=where
		e.global_position=where
		e.button_index=MOUSE_BUTTON_LEFT
		root.push_input(e,true)

func seat(index: int) -> Vector2:
	var point:Vector2=game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	return game.view.position+point

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func depart() -> void:
	click(Vector2(194,790))
	await frames(19)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(2)
	click(seat(4))
	var classic:Dictionary=game.route.snapshot()
	click(Vector2(265,62))
	await frames(1)
	click(Vector2(181,287))
	await frames(1)
	var beginning:Dictionary=game.route.snapshot()
	click(seat(6))
	click(seat(1))
	var wrong_move:Dictionary=game.route.snapshot()
	await depart()
	var unloaded:Dictionary=game.route.snapshot()
	click(seat(0))
	click(seat(7))
	var before_crossing:Dictionary=game.route.snapshot()
	await depart()
	var blocked:Dictionary=game.route.snapshot()
	await depart()
	expect(game.route.stop==3 and game.route.blocked()>0 and game.route.snapshot()==blocked,"Wrong last ticket can serve Mercado yet trap a traveler at Muelle")
	expect(game.undo.visible,"The trap must have a visible rewind instead of forcing a restart")
	click(Vector2(344,183))
	expect(game.route.snapshot()==before_crossing and game.route.stop==2,"Rewind reverses crossing, restoring the preceding platform and exact board")
	click(Vector2(344,183))
	click(Vector2(344,183))
	expect(game.route.snapshot()==unloaded,"Rewind puts both boarded riders back in the queue")
	click(Vector2(344,183))
	expect(game.route.snapshot()==wrong_move and game.route.delivered==0,"Rewind also undoes unloading and its score")
	click(Vector2(344,183))
	expect(game.route.snapshot()==beginning and game.route.remaining()==1,"Rewind returns the one ticket without restarting the mode")
	if failures==0:
		click(seat(3))
		click(seat(7))
		await depart()
		click(seat(0))
		click(seat(7))
		await depart()
		await depart()
		expect(game.route.finished and game.route.delivered==5 and game.dispatch_marks.has("0"),"A rewound turn still completes the certified route")
		click(Vector2(265,62))
		await frames(1)
		click(Vector2(265,649))
		expect(game.route.snapshot()==classic,"Classic run is unchanged")
	print("Playable Godot dispatch rewind: ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
