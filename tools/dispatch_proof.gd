extends SceneTree

var game
var failures := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func press(where: Vector2, down: bool) -> void:
	var e:=InputEventMouseButton.new()
	e.pressed=down
	e.position=where
	e.global_position=where
	e.button_index=MOUSE_BUTTON_LEFT
	root.push_input(e,true)

func click(where: Vector2) -> void:
	press(where,true)
	press(where,false)

func mouse_to(where: Vector2) -> void:
	var e:=InputEventMouseMotion.new()
	e.position=where
	e.global_position=where
	e.button_mask=MOUSE_BUTTON_MASK_LEFT
	root.push_input(e,true)

func spot(index: int) -> Vector2:
	var point:Vector2=game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	return game.view.position+point

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func site_photo(name: String) -> void:
	var out:=OS.get_environment("DISPATCH_PROOF")
	if not out.is_empty():
		DirAccess.make_dir_recursive_absolute(out)
		expect(root.get_texture().get_image().save_png(out.path_join(name+".png"))==OK,"Save a live capture: "+name)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(2)
	click(spot(4))
	expect(game.route.cells[4]>=0,"Classic begins as usual and the projected board still takes input")
	var preserved:Dictionary=game.route.snapshot()
	click(Vector2(265,62))
	await frames(2)
	expect(game.dispatch_layer.visible and game.dispatch_list.get_child_count()==6,"Dispatch primary button must open its six playable jobs")
	site_photo("01-turnos")
	click(Vector2(183,287))
	await frames(2)
	expect(game.route.has_method("phase") and game.route.phase()=="unload" and game.tickets.text=="◆ 1/1","Visible first job requires unloading with one shared ticket")
	var blocked:Dictionary=game.route.snapshot()
	click(Vector2(194,790))
	expect(game.route.snapshot()==blocked,"Cannot depart blocked")
	press(spot(3),true)
	mouse_to(spot(7))
	await frames(2)
	expect(game.forecast_hint.begins_with("Si sueltas") and game.carriage.drag_target==7 and game.route.snapshot()==blocked,"Hover evaluates destination without spending a ticket")
	site_photo("02-pronostico")
	press(spot(7),false)
	expect(game.route.cells[7]==2 and game.tickets.text=="◆ 0/1","Dropping spends the one available ticket")
	click(Vector2(344,183))
	expect(game.route.snapshot()==blocked and game.tickets.text=="◆ 1/1","Visible undo restores the exact state and ticket")
	press(spot(3),true)
	mouse_to(spot(7))
	press(spot(7),false)
	click(Vector2(194,790))
	await frames(18)
	expect(game.route.phase()=="load" and game.ready_button.disabled and game.route.waiting.size()==2,"Passengers must unload first; button now protects against leaving any behind")
	click(spot(0))
	click(spot(7))
	expect(game.route.phase()=="advance" and not game.ready_button.disabled,"Both required riders can board, without spending a ticket")
	click(Vector2(194,790))
	await frames(13)
	expect(game.route.stop==3 and game.route.remaining()==0,"Other platform carries the remaining budget")
	click(Vector2(194,790))
	await frames(18)
	expect(game.route.finished and game.route.delivered==5 and game.dispatch_marks.has("0"),"Completes the two-stop challenge with every required arrival")
	site_photo("03-resuelto")
	click(Vector2(194,790))
	await frames(2)
	expect(game.dispatch_layer.visible,"Results offer another job instead of looping blindly")
	click(Vector2(265,649))
	expect(game.route.snapshot()==preserved and not game.dispatch_layer.visible,"Classic restores the exact previous run")
	print("Playable Godot dispatch proof: ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
